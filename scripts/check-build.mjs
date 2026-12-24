// Verifies the static build is crawler-ready: real HTML with meta tags and body text.
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import matter from "gray-matter";

const OUT = "build/client";
const read = (p) => fs.readFile(path.join(OUT, p), "utf8");
let failures = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures++;
    console.log(`  ✗ ${name}\n    ${error.message}`);
  }
}

const files = (await fs.readdir("articles")).filter((f) => f.endsWith(".md"));
const articles = await Promise.all(
  files.map(async (f) => ({ slug: f.replace(/\.md$/, ""), ...matter(await fs.readFile(`articles/${f}`, "utf8")) })),
);
const published = articles.filter((a) => a.data.draft !== true);

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const contains = (html, text, label) =>
  assert.ok(html.includes(text) || html.includes(escapeHtml(text)), `${label} not found: ${text.slice(0, 80)}`);

console.log("check-build");

await check("every published article has a prerendered HTML page", async () => {
  const missing = [];
  for (const a of published) {
    await fs.access(path.join(OUT, "posts", a.slug, "index.html")).catch(() => missing.push(a.slug));
  }
  assert.deepEqual(missing, []);
});

const sample = published.find((a) => a.slug === "when-your-mocks-lie-contract-testing-with-twd") ?? published[0];
await check(`article HTML is complete (${sample.slug})`, async () => {
  const html = await read(`posts/${sample.slug}/index.html`);
  contains(html, `<title>${sample.data.title} | Kevin Martínez</title>`, "title");
  contains(html, `<meta name="description" content="${sample.data.description}"`, "meta description");
  contains(html, `<meta property="og:title" content="${sample.data.title}"`, "og:title");
  contains(html, `<link rel="canonical" href="https://www.kevinmartinez.dev/posts/${sample.slug}/"`, "canonical");
  contains(html, `<meta property="og:url" content="https://www.kevinmartinez.dev/posts/${sample.slug}/"`, "og:url");
  const sentence = sample.content
    .split("\n")
    .find((l) => /^[A-Z][^`*_\[\]<>]{60,}$/.test(l.trim()))
    ?.trim()
    .slice(0, 60);
  assert.ok(sentence, "no plain sentence found in sample body");
  contains(html, sentence, "body text");
});

for (const page of ["index.html", "posts/index.html", "about/index.html", "404.html"]) {
  await check(`${page} exists with a <title>`, async () => {
    assert.match(await read(page), /<title>[^<]+<\/title>/);
  });
}

await check("rss.xml lists every post", async () => {
  const xml = await read("rss.xml");
  assert.equal((xml.match(/<item>/g) ?? []).length, published.length);
});

await check("sitemap.xml lists every post", async () => {
  const xml = await read("sitemap.xml");
  const locs = xml.match(/<loc>[^<]*\/posts\/[^<]+<\/loc>/g) ?? [];
  assert.equal(locs.length, published.length);
  assert.ok(locs.every((l) => l.endsWith("/</loc>")), "every sitemap URL ends with a slash");
});

await check("robots.txt allows crawling and points to the sitemap", async () => {
  const robots = await read("robots.txt");
  assert.match(robots, /^Sitemap: https:\/\/www\.kevinmartinez\.dev\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /^Disallow: \/$/m);
});

const pageUrl = (slug) => `https://www.kevinmartinez.dev/posts/${slug}/`;
const hreflang = (html, lang) => html.match(new RegExp(`<link rel="alternate" hrefLang="${lang}" href="([^"]+)"`, "i"))?.[1];

await check("Spanish posts are served as Spanish documents", async () => {
  const wrong = [];
  for (const a of published) {
    const html = await read(`posts/${a.slug}/index.html`);
    const expected = a.data.lang === "es" ? "es" : "en";
    if (!html.includes(`<html lang="${expected}"`)) wrong.push(a.slug);
  }
  assert.deepEqual(wrong, []);
});

await check("translated posts point at each other with hreflang", async () => {
  const pairs = published.filter((a) => a.data.translation);
  assert.ok(pairs.length > 0, "no post declares a translation");
  for (const a of pairs) {
    const lang = a.data.lang === "es" ? "es" : "en";
    const other = lang === "es" ? "en" : "es";
    for (const [slug, self, alt, altSlug] of [
      [a.slug, lang, other, a.data.translation],
      [a.data.translation, other, lang, a.slug],
    ]) {
      const html = await read(`posts/${slug}/index.html`);
      assert.equal(hreflang(html, self), pageUrl(slug), `${slug}: hreflang="${self}" should be itself`);
      assert.equal(hreflang(html, alt), pageUrl(altSlug), `${slug}: hreflang="${alt}" should be ${altSlug}`);
      assert.ok(hreflang(html, "x-default"), `${slug}: missing x-default`);
    }
  }
});

await check("every post has valid BlogPosting structured data", async () => {
  for (const a of published) {
    const html = await read(`posts/${a.slug}/index.html`);
    const raw = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1];
    assert.ok(raw, `${a.slug}: no JSON-LD`);
    const ld = JSON.parse(raw);
    assert.equal(ld["@type"], "BlogPosting", a.slug);
    for (const key of ["headline", "datePublished", "image", "author", "inLanguage"]) {
      assert.ok(ld[key], `${a.slug}: JSON-LD is missing ${key}`);
    }
  }
});

await check("post bodies link to this site with paths, not full URLs", async () => {
  const offenders = [];
  for (const a of published) {
    const html = await read(`posts/${a.slug}/index.html`);
    const prose = html.slice(html.indexOf('class="prose"'), html.indexOf("</article>"));
    if (/href="https?:\/\/(www\.)?kevinmartinez\.dev/.test(prose)) offenders.push(a.slug);
  }
  assert.deepEqual(offenders, []);
});

await check("dev-only test page is not shipped", async () => {
  await assert.rejects(fs.access(path.join(OUT, "testing")));
});

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll build checks passed");
