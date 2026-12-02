import { getCollection, type CollectionEntry } from "astro:content";
import { LANGS, blogUrl, isLang, otherLang, tagUrl, type Lang } from "./i18n";

export type Post = CollectionEntry<"blog">;

// Entry ids are "<lang>/<slug>" (src/content/blog/es/*.md, src/content/blog/en/*.md). A post and
// its translation share the slug, which is how the two versions find each other.
export function postLang(post: Post): Lang {
  const lang = post.id.split("/")[0];
  if (!isLang(lang)) throw new Error(`Blog post "${post.id}" must live in one of: ${LANGS.join(", ")}`);
  return lang;
}

export function postSlug(post: Post): string {
  return post.id.slice(post.id.indexOf("/") + 1);
}

/** Published posts in one language, newest first. */
export async function getPosts(lang: Lang): Promise<Post[]> {
  const posts = await getCollection("blog", (post) => !post.data.draft && postLang(post) === lang);
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export function getTags(posts: Post[]): string[] {
  return [...new Set(posts.flatMap((post) => post.data.tags))].sort();
}

/** The published version of `post` in the other language, if there is one. */
export async function getTranslation(post: Post): Promise<Post | undefined> {
  const slug = postSlug(post);
  const posts = await getPosts(otherLang(postLang(post)));
  return posts.find((other) => postSlug(other) === slug);
}

export interface Alternate {
  lang: Lang;
  href: string;
}

/** hreflang alternates for a post: itself plus its translation when it exists. */
export async function postAlternates(post: Post): Promise<Alternate[]> {
  const translation = await getTranslation(post);
  return [post, translation]
    .filter((entry): entry is Post => entry !== undefined)
    .map((entry) => ({ lang: postLang(entry), href: blogUrl(postLang(entry), postSlug(entry)) }))
    .sort((a, b) => LANGS.indexOf(a.lang) - LANGS.indexOf(b.lang));
}

/** hreflang alternates for a tag page: every language that has posts with that tag. */
export async function tagAlternates(tag: string): Promise<Alternate[]> {
  const alternates: Alternate[] = [];
  for (const lang of LANGS) {
    if (getTags(await getPosts(lang)).includes(tag)) alternates.push({ lang, href: tagUrl(lang, tag) });
  }
  return alternates;
}

export const indexAlternates: Alternate[] = LANGS.map((lang) => ({ lang, href: blogUrl(lang) }));
