// Blog languages. Posts are written in Spanish (the default, unprefixed URLs) and offered in
// English under /en, mostly through automatic translation (scripts/translate-post.mjs).
export const LANGS = ["es", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "es";

export const LANG_NAMES: Record<Lang, string> = { es: "Español", en: "English" };
export const OG_LOCALES: Record<Lang, string> = { es: "es_LA", en: "en_US" };

// Copy follows BRAND.md: adapt, don't translate; Spanish uses tú and neutral Latin American Spanish.
export const UI = {
  es: {
    navWork: "Trabajo",
    navWriting: "Blog",
    navContact: "Contacto",
    philosophy: "Siempre hay un siguiente paso.",
    language: "Idioma",
    blogTitle: "Blog",
    blogDescription: "Notas sobre cómo construir productos con founders: decisiones, trade-offs y cómo lanzar sin estancarse.",
    allPosts: "← Todos los posts",
    tagDescription: (tag: string) => `Posts sobre ${tag}.`,
    empty: "Todavía no hay posts en español.",
    emptyOther: "Mientras tanto, puedes leer los que están en inglés.",
    translatedNote: "Escribí este post en inglés; esta versión en español es una traducción automática.",
    readOriginal: "Leer el original",
  },
  en: {
    navWork: "Work",
    navWriting: "Writing",
    navContact: "Contact",
    philosophy: "Always a next step.",
    language: "Language",
    blogTitle: "Writing",
    blogDescription: "Notes on building products with founders: decisions, trade-offs and shipping without getting stuck.",
    allPosts: "← All posts",
    tagDescription: (tag: string) => `Posts tagged ${tag}.`,
    empty: "No posts in English yet.",
    emptyOther: "Meanwhile, you can read the Spanish ones.",
    translatedNote: "I wrote this post in Spanish; this English version is an automatic translation.",
    readOriginal: "Read the original",
  },
} as const;

export function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

export function otherLang(lang: Lang): Lang {
  return lang === "es" ? "en" : "es";
}

function prefix(lang: Lang): string {
  return lang === DEFAULT_LANG ? "" : `/${lang}`;
}

export function blogUrl(lang: Lang, slug?: string): string {
  return slug ? `${prefix(lang)}/blog/${slug}` : `${prefix(lang)}/blog`;
}

export function tagUrl(lang: Lang, tag: string): string {
  return `${prefix(lang)}/blog/tag/${tag}`;
}

export function rssUrl(lang: Lang): string {
  return `${prefix(lang)}/rss.xml`;
}

export function formatDate(lang: Lang, date: Date): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(date);
}
