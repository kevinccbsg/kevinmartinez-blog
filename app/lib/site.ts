export const SITE = {
  url: "https://www.kevinmartinez.dev",
  name: "Kevin Martínez",
  fullName: "Kevin Julián Martínez Escobar",
  headline:
    "Senior Software Engineer focused on engineering quality, testing strategy and AI-assisted development. Creator of TWD.",
  ogImage: "/twd-og.png",
  links: {
    twd: "https://twd.dev",
    twdGithub: "https://github.com/BRIKEV/twd",
    twdNpm: "https://www.npmjs.com/package/twd-js",
    github: "https://github.com/kevinccbsg",
    linkedin: "https://www.linkedin.com/in/kevinjmartinez/",
    devto: "https://dev.to/kevinccbsg",
  },
} as const;

// Netlify serves every prerendered page from a folder and redirects /x to /x/,
// so canonical URLs, the sitemap and the feed use the trailing-slash form.
export function absoluteUrl(path: string) {
  const withSlash = path.endsWith("/") ? path : `${path}/`;
  return `${SITE.url}${withSlash}`;
}

export type Lang = "en" | "es";

const OG_LOCALE: Record<Lang, string> = { en: "en_US", es: "es_ES" };
// Size of public/twd-og.png, the fallback share image.
const OG_IMAGE_SIZE = { width: "1200", height: "630" };

const AUTHOR = {
  "@type": "Person",
  "@id": `${SITE.url}/#person`,
  name: SITE.fullName,
  alternateName: SITE.name,
  url: `${SITE.url}/about/`,
  image: `${SITE.url}/kevin.jpg`,
  sameAs: [SITE.links.github, SITE.links.linkedin, SITE.links.devto],
};

// Structured data for the home page: who the site belongs to.
export const siteJsonLd = {
  "script:ld+json": {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE.url}/#website`,
        url: `${SITE.url}/`,
        name: SITE.name,
        description: SITE.headline,
        inLanguage: "en",
        publisher: { "@id": AUTHOR["@id"] },
      },
      { ...AUTHOR, jobTitle: "Software Architect", description: SITE.headline },
    ],
  },
};

type MetaInput = {
  title?: string;
  description: string;
  path: string;
  image?: string;
  type?: "website" | "article";
  canonical?: string;
  publishedTime?: string;
  tags?: string[];
  lang?: Lang;
  /** The same page in other languages, as site paths. */
  alternates?: { lang: Lang; path: string }[];
};

export function pageMeta({ title, description, path, image, type = "website", canonical, publishedTime, tags = [], lang = "en", alternates = [] }: MetaInput) {
  const fullTitle = title ? `${title} | ${SITE.name}` : `${SITE.name} | Engineering quality, testing and TWD`;
  const url = absoluteUrl(path);
  const imageUrl = image ? (image.startsWith("http") ? image : `${SITE.url}${image}`) : `${SITE.url}${SITE.ogImage}`;
  return [
    { title: fullTitle },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonical ?? url },
    // Let Google show the large image preview in results and Discover.
    { name: "robots", content: "index, follow, max-image-preview:large" },
    // hreflang has to list the page itself as well as its translations.
    ...(alternates.length
      ? [
          { tagName: "link", rel: "alternate", hrefLang: lang, href: url },
          ...alternates.map((alt) => ({ tagName: "link", rel: "alternate", hrefLang: alt.lang, href: absoluteUrl(alt.path) })),
          {
            tagName: "link",
            rel: "alternate",
            hrefLang: "x-default",
            href: lang === "en" ? url : absoluteUrl((alternates.find((alt) => alt.lang === "en") ?? alternates[0]).path),
          },
        ]
      : []),
    { property: "og:type", content: type },
    { property: "og:site_name", content: SITE.name },
    { property: "og:title", content: title ?? SITE.name },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: imageUrl },
    ...(image
      ? []
      : [
          { property: "og:image:width", content: OG_IMAGE_SIZE.width },
          { property: "og:image:height", content: OG_IMAGE_SIZE.height },
        ]),
    { property: "og:locale", content: OG_LOCALE[lang] },
    ...alternates.map((alt) => ({ property: "og:locale:alternate", content: OG_LOCALE[alt.lang] })),
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title ?? SITE.name },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: imageUrl },
    ...(publishedTime ? [{ property: "article:published_time", content: publishedTime }] : []),
    ...(type === "article" ? [{ property: "article:author", content: SITE.fullName }] : []),
    ...tags.map((tag) => ({ property: "article:tag", content: tag })),
    ...(type === "article" && title
      ? [
          {
            "script:ld+json": {
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: title,
              description,
              image: imageUrl,
              datePublished: publishedTime,
              dateModified: publishedTime,
              inLanguage: lang,
              url,
              mainEntityOfPage: canonical ?? url,
              keywords: tags.join(", "),
              author: AUTHOR,
              publisher: { "@id": AUTHOR["@id"] },
            },
          },
        ]
      : []),
  ];
}

export function formatDate(date: string, lang: "en" | "es" = "en") {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === "es" ? "es-ES" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
