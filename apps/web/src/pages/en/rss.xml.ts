import type { APIContext } from "astro";
import { feed } from "../../rss";

export function GET(context: APIContext) {
  return feed(context, "en");
}
