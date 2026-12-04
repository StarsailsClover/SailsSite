import { marked } from "marked";
import type { TokenizerAndRendererExtension } from "marked";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import katex from "katex";

marked.setOptions({
  gfm: true,
  breaks: true,
});

function escapeAttribute(value: string) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function decodeAttribute(value: string) {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function mathPlaceholder(text: string, displayMode: boolean) {
  return `<span class="sails-math-placeholder" data-sails-math="${escapeAttribute(
    text.trim(),
  )}" data-sails-display="${displayMode ? "true" : "false"}"></span>`;
}

const blockMath: TokenizerAndRendererExtension = {
  name: "sailsBlockMath",
  level: "block",
  start(src) {
    const index = src.search(/\$\$|\\\[/);
    return index >= 0 ? index : undefined;
  },
  tokenizer(src) {
    const dollar = /^\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$(?:\n+|$)/.exec(src);
    const bracket = /^\\\[([\s\S]+?)\\\](?:\n+|$)/.exec(src);
    const match = dollar || bracket;
    if (!match) return undefined;
    return {
      type: "sailsBlockMath",
      raw: match[0],
      text: match[1].trim(),
      displayMode: true,
    };
  },
  renderer(token) {
    return mathPlaceholder(String(token.text || ""), true);
  },
};

const inlineMath: TokenizerAndRendererExtension = {
  name: "sailsInlineMath",
  level: "inline",
  start(src) {
    const index = src.search(/\$|\\\(/);
    return index >= 0 ? index : undefined;
  },
  tokenizer(src) {
    const dollar =
      /^\$(?!\$)(?!\s)((?:\\.|[^$\n])+?)(?<!\s)\$(?!\$)/.exec(src);
    const paren = /^\\\(([^\n]+?)\\\)/.exec(src);
    const match = dollar || paren;
    if (!match) return undefined;
    return {
      type: "sailsInlineMath",
      raw: match[0],
      text: match[1].trim(),
      displayMode: false,
    };
  },
  renderer(token) {
    return mathPlaceholder(String(token.text || ""), false);
  },
};

function renderMathPlaceholders(html: string) {
  return html.replace(
    /<span class="sails-math-placeholder" data-sails-math="([^"]*)" data-sails-display="(true|false)"><\/span>/g,
    (_match, encoded, display) => {
      try {
        return katex.renderToString(decodeAttribute(encoded), {
          displayMode: display === "true",
          throwOnError: false,
          strict: "ignore",
          trust: false,
          output: "htmlAndMathml",
          errorColor: "#c8514a",
        });
      } catch {
        return `<code>${encoded}</code>`;
      }
    },
  );
}

function transformMediaSyntax(markdown: string) {
  let output = String(markdown || "");
  output = output.replace(
    /!\[([^\]]*)\]\(((?:https?:\/\/|\/uploads\/)[^)\s]+?\.(?:mp4|webm|mov)(?:\?[^)\s]*)?)\)/gi,
    (_match, alt, url) =>
      `<video class="markdown-video" controls preload="metadata" playsinline aria-label="${escapeAttribute(alt || "视频")}"><source src="${escapeAttribute(url)}"></video>`,
  );
  output = output.replace(
    /!\[([^\]]*)\]\(((?:https?:\/\/|\/uploads\/)[^)\s]+?\.(?:mp3|m4a|ogg)(?:\?[^)\s]*)?)\)/gi,
    (_match, alt, url) =>
      `<audio class="markdown-audio" controls preload="metadata" aria-label="${escapeAttribute(alt || "音频")}"><source src="${escapeAttribute(url)}"></audio>`,
  );
  output = output.replace(
    /^(\s*)((?:https?:\/\/|\/uploads\/)\S+?\.(?:mp4|webm|mov)(?:\?\S*)?)\s*$/gim,
    (_match, indent, url) =>
      `${indent}<video class="markdown-video" controls preload="metadata" playsinline><source src="${escapeAttribute(url)}"></video>`,
  );
  return output;
}

const renderer = {
  code({ text, lang }: { text: string; lang?: string }) {
    const language = String(lang || "").trim().split(/\s+/)[0];
    const highlighted =
      language && hljs.getLanguage(language)
        ? hljs.highlight(text, { language }).value
        : hljs.highlightAuto(text).value;
    return `<div class="code-block-shell"><pre class="code-block" data-language="${escapeAttribute(
      language || "text",
    )}"><code class="hljs">${highlighted}</code></pre></div>`;
  },
  link({
    href,
    title,
    tokens,
  }: {
    href: string;
    title?: string | null;
    tokens: unknown[];
  }) {
    const label = (this as { parser: { parseInline: (value: unknown[]) => string } }).parser.parseInline(tokens);
    const external = /^https?:\/\//i.test(href);
    return `<a href="${escapeAttribute(href)}"${title ? ` title="${escapeAttribute(title)}"` : ""}${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}</a>`;
  },
};

marked.use({ renderer });
marked.use({ extensions: [blockMath, inlineMath] });

export function renderMarkdown(markdown: string) {
  const html = marked.parse(transformMediaSyntax(markdown), {
    async: false,
  }) as string;
  const sanitized = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ["video", "audio", "source"],
    ADD_ATTR: [
      "target",
      "rel",
      "loading",
      "decoding",
      "controls",
      "preload",
      "playsinline",
      "poster",
      "type",
      "class",
      "data-language",
      "data-sails-math",
      "data-sails-display",
    ],
  });
  return renderMathPlaceholders(sanitized);
}
