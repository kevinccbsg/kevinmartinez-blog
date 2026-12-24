// dev.to copies of these posts should name this site as the original, otherwise search
// engines see two competing copies and usually keep dev.to's. This lists every dev.to
// article whose canonical_url is not this site's URL for the post, and can fix them.
//
//   npm run devto:canonical                              # report only, no key needed
//   DEVTO_API_KEY=... npm run devto:canonical -- --apply # update dev.to
//
// The key comes from https://dev.to/settings/extensions. Nothing is written without --apply.
import fs from "node:fs/promises";
import matter from "gray-matter";

const USERNAME = "kevinccbsg";
const API = "https://dev.to/api";
const SITE_URL = "https://www.kevinmartinez.dev";
const apply = process.argv.includes("--apply");
const apiKey = process.env.DEVTO_API_KEY;

if (apply && !apiKey) {
  console.error("--apply needs DEVTO_API_KEY in the environment.");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Accept: "application/vnd.forem.api-v1+json", "Content-Type": "application/json" };

async function request(url, options = {}, attempt = 1) {
  const res = await fetch(url, { ...options, headers: { ...headers, ...options.headers } });
  if ((res.status === 429 || res.status >= 500) && attempt <= 5) {
    await sleep(2000 * attempt);
    return request(url, options, attempt + 1);
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

// dev.to URL -> the URL of the same post on this site, from each article's devto_url.
const expected = new Map();
const siteUrls = new Set();
for (const file of (await fs.readdir("articles")).filter((f) => f.endsWith(".md"))) {
  const { data } = matter(await fs.readFile(`articles/${file}`, "utf8"));
  if (data.draft === true) continue;
  const url = `${SITE_URL}/posts/${file.replace(/\.md$/, "")}/`;
  siteUrls.add(url);
  if (typeof data.devto_url === "string") expected.set(data.devto_url.trim(), url);
}

const list = [];
for (let page = 1; ; page++) {
  const batch = await request(`${API}/articles?username=${USERNAME}&per_page=100&page=${page}`);
  list.push(...batch);
  if (batch.length < 100) break;
}

const wrong = [];
const unknown = [];
for (const article of list) {
  // Posts written here first have no devto_url; their dev.to copy already names this
  // site, possibly without www or the trailing slash, which costs a redirect.
  const normalized = article.canonical_url
    .replace(/^https?:\/\/(www\.)?kevinmartinez\.dev/, SITE_URL)
    .replace(/\/?$/, "/");
  const target = expected.get(article.url) ?? (siteUrls.has(normalized) ? normalized : undefined);
  if (!target) unknown.push(article);
  else if (article.canonical_url !== target) wrong.push({ article, target });
}

console.log(`${list.length} articles on dev.to, ${list.length - wrong.length - unknown.length} already point here.`);
if (unknown.length) {
  console.log(`\n${unknown.length} not in articles/ (skipped):`);
  for (const a of unknown) console.log(`  ${a.url}`);
}
if (!wrong.length) process.exit(0);

console.log(`\n${wrong.length} with a different canonical_url:`);
let failed = 0;
for (const { article, target } of wrong) {
  console.log(`  ${article.url}\n    now:    ${article.canonical_url}\n    wanted: ${target}`);
  if (!apply) continue;
  const updated = await request(`${API}/articles/${article.id}`, {
    method: "PUT",
    headers: { "api-key": apiKey },
    body: JSON.stringify({ article: { canonical_url: target } }),
  });
  // An article written with front matter on dev.to keeps the value from its front matter.
  if (updated.canonical_url === target) console.log("    updated");
  else {
    failed++;
    console.log(`    NOT updated (dev.to still says ${updated.canonical_url}); set canonical_url in the post's front matter on dev.to`);
  }
  await sleep(1500);
}

if (!apply) console.log("\nReport only. Run again with DEVTO_API_KEY and --apply to update dev.to.");
else if (failed) process.exit(1);
