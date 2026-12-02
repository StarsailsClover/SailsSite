import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { renderMarkdown } from "@/lib/markdown";
import type { WikiTerm } from "@/lib/api";

const SKIP_TAGS = new Set(["A", "CODE", "PRE", "H1", "H2", "H3", "H4", "H5", "H6", "SCRIPT", "STYLE"]);

function insideSkipped(node: Node, root: HTMLElement) {
  let element = node.parentElement;
  while (element && element !== root) {
    if (SKIP_TAGS.has(element.tagName)) return true;
    element = element.parentElement;
  }
  return false;
}

export default function MarkdownView({
  source,
  wikiTerms = [],
}: {
  source: string;
  wikiTerms?: WikiTerm[];
}) {
  const rootRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const cleanups: Array<() => void> = [];
    root.querySelectorAll<HTMLPreElement>("pre.code-block").forEach((pre) => {
      if (pre.querySelector(".code-copy")) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.textContent = "复制";
      button.setAttribute("aria-label", "复制代码");
      const copy = async () => {
        const code = pre.querySelector("code")?.textContent ?? "";
        try {
          await navigator.clipboard.writeText(code);
          button.textContent = "已复制";
          window.setTimeout(() => {
            button.textContent = "复制";
          }, 1500);
        } catch {
          button.textContent = "复制失败";
        }
      };
      button.addEventListener("click", copy);
      pre.appendChild(button);
      cleanups.push(() => button.removeEventListener("click", copy));
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [source]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || wikiTerms.length === 0) return;
    const terms = [...wikiTerms].sort((a, b) => b.term.length - a.term.length);
    const used = new Set<string>();
    const cleanups: Array<() => void> = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

    for (const textNode of textNodes) {
      if (insideSkipped(textNode, root)) continue;
      const text = textNode.nodeValue ?? "";
      if (!text.trim()) continue;
      const lower = text.toLowerCase();
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      let changed = false;

      while (cursor < text.length) {
        let best: { term: string; pageTitle: string; position: number; key: string } | null = null;
        for (const item of terms) {
          const key = item.term.toLowerCase();
          if (item.term.length < 2 || used.has(key)) continue;
          const position = lower.indexOf(key, cursor);
          if (position < 0) continue;
          if (/^[\x20-\x7e]+$/.test(item.term)) {
            const before = position > 0 ? text[position - 1] : "";
            const after = text[position + item.term.length] ?? "";
            if (/[A-Za-z0-9_]/.test(before) || /[A-Za-z0-9_]/.test(after)) continue;
          }
          if (!best || position < best.position || (position === best.position && item.term.length > best.term.length)) {
            best = { term: item.term, pageTitle: item.pageTitle, position, key };
          }
        }
        if (!best) break;
        if (best.position > cursor) {
          fragment.appendChild(document.createTextNode(text.slice(cursor, best.position)));
        }
        const link = document.createElement("a");
        link.className = "wiki-link";
        const internalHref = `/wiki/${encodeURIComponent(best.pageTitle)}`;
        link.href = internalHref;
        link.title = `站内词条：${best.pageTitle}`;
        link.dataset.wikiTitle = best.pageTitle;
        link.textContent = text.slice(best.position, best.position + best.term.length);
        link.setAttribute("aria-label", `${link.textContent}，查看站内词条`);
        const openEntry = (event: MouseEvent) => {
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ) {
            return;
          }
          event.preventDefault();
          navigate(internalHref);
        };
        link.addEventListener("click", openEntry);
        cleanups.push(() => link.removeEventListener("click", openEntry));
        fragment.appendChild(link);
        used.add(best.key);
        cursor = best.position + best.term.length;
        changed = true;
      }

      if (!changed) continue;
      if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
      textNode.parentNode?.replaceChild(fragment, textNode);
    }
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [navigate, source, wikiTerms]);

  return (
    <article
      ref={rootRef}
      className="markdown-body"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }}
    />
  );
}
