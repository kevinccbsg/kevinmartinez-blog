import { Marked, type Token, type Tokens } from "marked";
import { createHighlighter, type Highlighter } from "shiki";

const LANGS = [
  "ts", "tsx", "js", "jsx", "json", "bash", "shell", "html", "css", "vue",
  "yaml", "diff", "md", "sql", "graphql", "toml", "xml", "dockerfile", "python",
] as const;

const ALIASES: Record<string, string> = {
  typescript: "ts", javascript: "js", sh: "bash", zsh: "bash", console: "bash",
  yml: "yaml", markdown: "md", shellscript: "bash",
};

let highlighter: Promise<Highlighter> | undefined;

function getHighlighter() {
  highlighter ??= createHighlighter({ themes: ["github-light", "github-dark"], langs: [...LANGS] });
  return highlighter;
}

function resolveLang(lang: string | undefined): string {
  const name = (lang ?? "").trim().split(/\s+/)[0].toLowerCase();
  const resolved = ALIASES[name] ?? name;
  return (LANGS as readonly string[]).includes(resolved) ? resolved : "text";
}

const marked = new Marked({ gfm: true });

// Links to this site written as full URLs (posts are cross-posted, so some are) become
// paths: no 301 through the bare domain, and they navigate client-side like any other.
const OWN_ORIGIN = /^https?:\/\/(?:www\.)?kevinmartinez\.dev(?=\/|$)/i;

// The first image is usually above the fold; every later one can wait for scroll.
function lazyLoadImages(html: string): string {
  let seen = 0;
  return html.replace(/<img /g, (tag) => (seen++ === 0 ? tag : '<img loading="lazy" decoding="async" '));
}

export async function renderMarkdown(source: string): Promise<string> {
  const shiki = await getHighlighter();
  const tokens = marked.lexer(source);

  marked.walkTokens(tokens, (token: Token) => {
    if (token.type === "link") {
      const link = token as Tokens.Link;
      link.href = link.href.replace(OWN_ORIGIN, "") || "/";
      return;
    }
    if (token.type !== "code") return;
    const code = token as Tokens.Code;
    const html = shiki.codeToHtml(code.text, {
      lang: resolveLang(code.lang),
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
    });
    // Swap the code token for pre-rendered HTML.
    Object.assign(token, { type: "html", block: true, pre: false, raw: code.raw, text: html });
  });

  return lazyLoadImages(marked.parser(tokens));
}
