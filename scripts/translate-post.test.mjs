import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  brandVoice,
  buildTranslatedPost,
  parsePost,
  parseTranslation,
  readBoolean,
  readString,
  userPrompt,
} from "./translate-post.mjs";

const spanish = `---
title: "Cómo decidir qué \\"no\\" construir"
description: Antes de escribir código, pregunta para quién es.
pubDate: 2026-12-01
tags:
  - founders
  - mvp
image: https://example.com/cover.png
draft: false
---

La mayoría de los MVPs no fallan por mal código.

\`\`\`dart
// Un comentario
final x = 1;
\`\`\`
`;

test("parsePost reads ordered entries, multi-line values and the body", () => {
  const { entries, body } = parsePost(spanish);
  assert.deepEqual(
    entries.map((e) => e.key),
    ["title", "description", "pubDate", "tags", "image", "draft"],
  );
  assert.deepEqual(entries.find((e) => e.key === "tags").lines, ["tags:", "  - founders", "  - mvp"]);
  assert.match(body, /^\nLa mayoría/);
});

test("readString handles double-quoted, single-quoted and plain values", () => {
  const { entries } = parsePost(spanish);
  assert.equal(readString(entries, "title"), 'Cómo decidir qué "no" construir');
  assert.equal(readString(entries, "description"), "Antes de escribir código, pregunta para quién es.");
  assert.equal(readString(parsePost("---\ntitle: 'It''s fine'\n---\n").entries, "title"), "It's fine");
  assert.throws(() => readString(parsePost("---\ntitle: >\n  folded\n---\n").entries, "title"), /single-line/);
});

test("buildTranslatedPost replaces title and description, keeps the rest and marks it translated", () => {
  const { entries } = parsePost(spanish.replace("draft: false", "draft: false\ntranslated: false"));
  const output = buildTranslatedPost(entries, {
    title: 'How to decide what "not" to build',
    description: "Before writing code, ask who it is for.",
    body: "Most MVPs don't fail because of bad code.\n",
  });
  assert.equal(
    output,
    `---
title: "How to decide what \\"not\\" to build"
description: "Before writing code, ask who it is for."
pubDate: 2026-12-01
tags:
  - founders
  - mvp
image: https://example.com/cover.png
draft: false
translated: true
---

Most MVPs don't fail because of bad code.
`,
  );
  assert.equal(readBoolean(parsePost(output).entries, "translated"), true);
});

test("parseTranslation extracts the three parts and rejects incomplete replies", () => {
  const reply = "<title>T</title>\n<description>D</description>\n<body>\n## Heading\n\nText\n</body>";
  assert.deepEqual(parseTranslation(reply), { title: "T", description: "D", body: "## Heading\n\nText" });
  assert.throws(() => parseTranslation("<title>T</title><description>D</description>"), /<body>/);
  assert.throws(() => parseTranslation("<title></title><description>D</description><body>x</body>"), /title is empty/);
});

test("the prompt carries the brand voice section and the post", () => {
  const voice = brandVoice(readFileSync(new URL("../BRAND.md", import.meta.url), "utf8"));
  assert.match(voice, /^## 4\. Personality and voice/);
  assert.match(voice, /adapt, don't translate/);
  assert.doesNotMatch(voice, /## 5\. Content/);
  assert.match(userPrompt({ title: "T", description: "D", body: "\nB\n" }), /<body>\nB\n<\/body>$/);
});
