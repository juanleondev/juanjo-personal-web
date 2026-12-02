#!/usr/bin/env node
// Translates a Spanish blog post (the source of truth) into English with Claude.
//
//   npm run translate -- <slug | path/to/es/post.md> [--force] [--dry-run]
//
// Writes apps/web/src/content/blog/en/<same file name> with the same frontmatter, the title and
// description translated, and `translated: true`. Re-run it after editing the Spanish post to
// refresh the English version. An English file without `translated: true` was written by hand
// and is only overwritten with --force. --dry-run prints the request instead of calling the API.
//
// Needs ANTHROPIC_API_KEY in the environment or the repo-root .env (see .env.example).
// TRANSLATE_MODEL overrides the model.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BLOG_DIR = join(ROOT, "apps/web/src/content/blog");
const SOURCE_DIR = join(BLOG_DIR, "es");
const TARGET_DIR = join(BLOG_DIR, "en");
const DEFAULT_MODEL = "claude-opus-5-5";

/** Splits a Markdown file into ordered top-level frontmatter entries and the body. */
export function parsePost(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error("The post has no frontmatter block.");
  const entries = [];
  for (const line of match[1].split(/\r?\n/)) {
    const key = /^([A-Za-z_][\w-]*):/.exec(line);
    if (key) entries.push({ key: key[1], lines: [line] });
    else if (entries.length > 0) entries.at(-1).lines.push(line); // list items, folded values
    else if (line.trim()) throw new Error(`Unexpected frontmatter line: ${line}`);
  }
  return { entries, body: match[2] };
}

/** Reads a single-line YAML string value (plain, 'single' or "double" quoted). */
export function readString(entries, key) {
  const entry = entries.find((e) => e.key === key);
  if (!entry) throw new Error(`The frontmatter has no "${key}".`);
  const value = entry.lines[0].slice(key.length + 1).trim();
  if (entry.lines.length > 1 || !value || /^[|>]/.test(value)) {
    throw new Error(`"${key}" must be a single-line string in the frontmatter.`);
  }
  if (value.startsWith('"')) return JSON.parse(value);
  if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

export function readBoolean(entries, key) {
  const entry = entries.find((e) => e.key === key);
  return entry ? entry.lines[0].slice(key.length + 1).trim() === "true" : false;
}

/** Rebuilds the post with new title/description and `translated: true`; other keys are kept as written. */
export function buildTranslatedPost(entries, { title, description, body }) {
  const replaced = { title: `title: ${JSON.stringify(title)}`, description: `description: ${JSON.stringify(description)}` };
  const lines = entries
    .filter((entry) => entry.key !== "translated")
    .flatMap((entry) => (entry.key in replaced ? [replaced[entry.key]] : entry.lines));
  return `---\n${[...lines, "translated: true"].join("\n")}\n---\n\n${body.trim()}\n`;
}

/** Section 4 of BRAND.md (personality, voice, languages), so the prompt follows the brand book as it evolves. */
export function brandVoice(brand) {
  const start = brand.indexOf("## 4. Personality and voice");
  if (start === -1) throw new Error('BRAND.md has no "## 4. Personality and voice" section.');
  const end = brand.indexOf("\n---\n", start);
  return brand.slice(start, end === -1 ? undefined : end).trim();
}

export function systemPrompt(voice) {
  return `You translate blog posts by Juanjo (juanjodev.com) from Spanish into English.

Adapt, don't translate: write the post the way Juanjo would have written it in English. Keep his meaning, opinions, stories, examples and structure, but use natural English phrasing instead of mirroring the Spanish sentences. Do not add, drop or soften ideas.

His brand book defines the voice:

<brand_voice>
${voice}
</brand_voice>

Markdown rules:
- Keep the Markdown/MDX structure as it is: headings, lists, emphasis, links, images, tables, horizontal rules and blank lines.
- Do not change code, inline code, URLs, file paths, HTML/JSX tags, import/export lines or component props. Inside code blocks, only translate comments written in Spanish.
- Translate link text and image alt text.
- Keep product names and technical terms as they are commonly written in English.

Reply with exactly these three parts and nothing else:
<title>translated title</title>
<description>translated description</description>
<body>
translated Markdown body
</body>`;
}

export function userPrompt({ title, description, body }) {
  return `Translate this post.\n\n<title>${title}</title>\n<description>${description}</description>\n<body>\n${body.trim()}\n</body>`;
}

/** Extracts the translated parts from the model's reply. */
export function parseTranslation(text) {
  const tag = (name) => {
    const open = text.indexOf(`<${name}>`);
    const close = text.lastIndexOf(`</${name}>`);
    if (open === -1 || close < open) throw new Error(`The translation has no <${name}> part.`);
    return text.slice(open + name.length + 2, close).trim();
  };
  const translation = { title: tag("title"), description: tag("description"), body: tag("body") };
  for (const [key, value] of Object.entries(translation)) {
    if (!value) throw new Error(`The translated ${key} is empty.`);
  }
  return translation;
}

function countFences(markdown) {
  return (markdown.match(/^\s*(```|~~~)/gm) ?? []).length;
}

function resolveSource(arg) {
  const candidates = /\.mdx?$/.test(arg)
    ? [resolve(arg)]
    : [join(SOURCE_DIR, `${arg}.md`), join(SOURCE_DIR, `${arg}.mdx`)];
  const source = candidates.find((path) => existsSync(path));
  if (!source) throw new Error(`No Spanish post found for "${arg}" (looked in ${relative(ROOT, SOURCE_DIR)}).`);
  if (dirname(source) !== SOURCE_DIR) throw new Error(`The source must be a Spanish post in ${relative(ROOT, SOURCE_DIR)}.`);
  return source;
}

async function translate(system, user) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  try {
    // Streaming keeps long posts clear of HTTP timeouts. On a policy refusal the API retries
    // the request on a fallback model ("default" routing).
    const message = await client.beta.messages
      .stream({
        model: process.env.TRANSLATE_MODEL || DEFAULT_MODEL,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high" },
        system,
        messages: [{ role: "user", content: user }],
      })
      .finalMessage();
    if (message.stop_reason === "refusal") throw new Error("The model declined to translate this post.");
    if (message.stop_reason === "max_tokens") throw new Error("The translation was cut off (max_tokens).");
    return message.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new Error("ANTHROPIC_API_KEY was rejected.");
    if (error instanceof Anthropic.RateLimitError) throw new Error("Rate limited by the API, try again in a moment.");
    if (error instanceof Anthropic.APIError) throw new Error(`API error ${error.status}: ${error.message}`);
    throw error;
  }
}

async function main(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith("--")));
  const [arg] = argv.filter((arg) => !arg.startsWith("--"));
  if (!arg) {
    console.error("Usage: npm run translate -- <slug | path/to/es/post.md> [--force] [--dry-run]");
    process.exit(1);
  }

  const source = resolveSource(arg);
  const target = join(TARGET_DIR, basename(source));
  if (existsSync(target) && !flags.has("--force") && !readBoolean(parsePost(readFileSync(target, "utf8")).entries, "translated")) {
    throw new Error(`${relative(ROOT, target)} was written by hand (no "translated: true"). Use --force to overwrite it.`);
  }

  const { entries, body } = parsePost(readFileSync(source, "utf8"));
  const post = { title: readString(entries, "title"), description: readString(entries, "description"), body };
  const system = systemPrompt(brandVoice(readFileSync(join(ROOT, "BRAND.md"), "utf8")));
  const user = userPrompt(post);

  if (flags.has("--dry-run")) {
    console.log(`Would write ${relative(ROOT, target)}\n\n--- system ---\n${system}\n\n--- user ---\n${user}`);
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Set ANTHROPIC_API_KEY in your shell or in the repo-root .env (see .env.example).");
  }

  console.log(`Translating ${relative(ROOT, source)}…`);
  const translation = parseTranslation(await translate(system, user));
  if (countFences(translation.body) !== countFences(body)) {
    console.warn("Warning: the number of code fences changed; check the code blocks in the translation.");
  }
  writeFileSync(target, buildTranslatedPost(entries, translation));
  console.log(`Wrote ${relative(ROOT, target)}. Review it before publishing.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  });
}
