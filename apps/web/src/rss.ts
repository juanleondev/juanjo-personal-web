import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { getPosts, postSlug } from "./blog";
import { UI, blogUrl, type Lang } from "./i18n";
import { SITE } from "./site";

/** One RSS feed per blog language: /rss.xml (Spanish) and /en/rss.xml. */
export async function feed(context: APIContext, lang: Lang) {
  const posts = await getPosts(lang);
  return rss({
    title: `${SITE.name} — ${UI[lang].blogTitle}`,
    description: UI[lang].blogDescription,
    site: context.site!,
    customData: `<language>${lang}</language>`,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: `${blogUrl(lang, postSlug(post))}/`,
      categories: post.data.tags,
    })),
  });
}
