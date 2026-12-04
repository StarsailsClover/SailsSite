import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageSquarePlus } from "lucide-react";
import { renderMarkdown } from "@/lib/markdown";
import type { AnnotationThread, WikiTerm } from "@/lib/api";

const SKIP_TAGS = new Set([
  "A",
  "CODE",
  "MARK",
  "PRE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "SCRIPT",
  "STYLE",
]);
const ANNOTATION_BLOCKS =
  "p, li, blockquote, td, th, dd, dt, figcaption";

export type AnnotationSelection = {
  quote: string;
  prefix: string;
  suffix: string;
};

function insideSkipped(node: Node, root: HTMLElement) {
  let element = node.parentElement;
  while (element && element !== root) {
    if (SKIP_TAGS.has(element.tagName)) return true;
    element = element.parentElement;
  }
  return false;
}

function closestAnnotationBlock(node: Node, root: HTMLElement) {
  const element =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  const block = element?.closest(ANNOTATION_BLOCKS);
  if (!block || !root.contains(block)) return null;
  return block as HTMLElement;
}

function collectTextNodes(root: HTMLElement) {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push(node);
  }
  return nodes;
}

function clearAnnotationMarks(root: HTMLElement) {
  root.querySelectorAll("mark.tech-annotation-mark").forEach((mark) => {
    mark.querySelectorAll(".tech-annotation-badge").forEach((badge) => badge.remove());
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    mark.remove();
  });
  root.normalize();
}

function wrapTextSegment(
  textNode: Text,
  start: number,
  end: number,
  thread: AnnotationThread,
) {
  if (start >= end || !textNode.parentNode) return null;
  const range = document.createRange();
  range.setStart(textNode, start);
  range.setEnd(textNode, end);
  const mark = document.createElement("mark");
  mark.className = "tech-annotation-mark";
  mark.dataset.threadId = thread.id;
  mark.tabIndex = 0;
  mark.setAttribute("role", "button");
  mark.setAttribute(
    "aria-label",
    `查看批注，${thread.participantCount} 人参与，${thread.messageCount} 条留言`,
  );
  mark.title = `${thread.participantCount} 人参与 · ${thread.messageCount} 条批注留言`;
  range.surroundContents(mark);
  return mark;
}

export default function MarkdownView({
  source,
  wikiTerms = [],
  annotationThreads = [],
  annotationEnabled = false,
  onRequestAnnotation,
  onOpenAnnotation,
}: {
  source: string;
  wikiTerms?: WikiTerm[];
  annotationThreads?: AnnotationThread[];
  annotationEnabled?: boolean;
  onRequestAnnotation?: (selection: AnnotationSelection) => void;
  onOpenAnnotation?: (threadId: string) => void;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const [selectionAction, setSelectionAction] =
    useState<AnnotationSelection | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const cleanups: Array<() => void> = [];
    root.querySelectorAll<HTMLElement>(".code-block-shell").forEach((shell) => {
      if (shell.querySelector(".code-copy")) return;
      const pre = shell.querySelector<HTMLPreElement>("pre.code-block");
      if (!pre) return;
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
      shell.appendChild(button);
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

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    clearAnnotationMarks(root);
    if (!annotationEnabled || annotationThreads.length === 0) return;

    for (const thread of annotationThreads) {
      if (!thread.quote || thread.messageCount < 1) continue;
      let rendered = false;
      const blocks = [...root.querySelectorAll<HTMLElement>(ANNOTATION_BLOCKS)];
      for (const block of blocks) {
        if (block.closest(ANNOTATION_BLOCKS) !== block) continue;
        const textNodes = collectTextNodes(block);
        if (textNodes.length === 0) continue;
        const text = textNodes.map((node) => node.data).join("");
        let searchFrom = 0;
        let quoteStart = -1;
        while (searchFrom <= text.length - thread.quote.length) {
          const candidate = text.indexOf(thread.quote, searchFrom);
          if (candidate < 0) break;
          const before = text.slice(0, candidate);
          const after = text.slice(candidate + thread.quote.length);
          const prefixMatches =
            !thread.prefix || before.endsWith(thread.prefix);
          const suffixMatches =
            !thread.suffix || after.startsWith(thread.suffix);
          if (prefixMatches && suffixMatches) {
            quoteStart = candidate;
            break;
          }
          searchFrom = candidate + 1;
        }
        if (quoteStart < 0) continue;

        const quoteEnd = quoteStart + thread.quote.length;
        const segments: Array<{ node: Text; start: number; end: number }> = [];
        let offset = 0;
        for (const node of textNodes) {
          const nodeStart = offset;
          const nodeEnd = nodeStart + node.data.length;
          const start = Math.max(quoteStart, nodeStart);
          const end = Math.min(quoteEnd, nodeEnd);
          if (start < end) {
            segments.push({
              node,
              start: start - nodeStart,
              end: end - nodeStart,
            });
          }
          offset = nodeEnd;
        }

        const marks: HTMLElement[] = [];
        for (const segment of segments) {
          if (insideSkipped(segment.node, block)) continue;
          const mark = wrapTextSegment(
            segment.node,
            segment.start,
            segment.end,
            thread,
          );
          if (mark) marks.push(mark);
        }
        if (marks.length === 0) continue;
        const badge = document.createElement("span");
        badge.className = "tech-annotation-badge";
        badge.textContent = String(thread.messageCount);
        badge.setAttribute("aria-hidden", "true");
        marks[marks.length - 1].appendChild(badge);
        rendered = true;
        if (rendered) break;
      }
    }
  }, [annotationEnabled, annotationThreads, source]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !annotationEnabled || !onOpenAnnotation) return;
    const activate = (target: Element | null) => {
      const mark = target?.closest<HTMLElement>(
        "mark.tech-annotation-mark[data-thread-id]",
      );
      if (!mark || !root.contains(mark)) return false;
      const threadId = mark.dataset.threadId;
      if (threadId) onOpenAnnotation(threadId);
      return true;
    };
    const onClick = (event: MouseEvent) => {
      if (activate(event.target as Element)) event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (activate(event.target as Element)) event.preventDefault();
    };
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKeyDown);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKeyDown);
    };
  }, [annotationEnabled, onOpenAnnotation]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !annotationEnabled || !onRequestAnnotation) {
      setSelectionAction(null);
      return;
    }
    let timer = 0;
    let pointerSelecting = false;

    const captureSelection = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
          setSelectionAction(null);
          return;
        }
        const range = selection.getRangeAt(0);
        if (
          !root.contains(range.startContainer) ||
          !root.contains(range.endContainer)
        ) {
          setSelectionAction(null);
          return;
        }
        const startBlock = closestAnnotationBlock(range.startContainer, root);
        const endBlock = closestAnnotationBlock(range.endContainer, root);
        if (!startBlock || startBlock !== endBlock) {
          setSelectionAction(null);
          return;
        }
        if (
          insideSkipped(range.startContainer, root) ||
          insideSkipped(range.endContainer, root)
        ) {
          setSelectionAction(null);
          return;
        }
        const selectionFragment = range.cloneContents();
        if (
          selectionFragment.querySelector(
            "a, code, pre, mark, h1, h2, h3, h4, h5, h6, script, style",
          )
        ) {
          setSelectionAction(null);
          return;
        }
        const rawQuote = range.toString();
        const quote = rawQuote.trim();
        if (quote.length < 2 || quote.length > 1200) {
          setSelectionAction(null);
          return;
        }
        const leadingWhitespace =
          rawQuote.length - rawQuote.trimStart().length;
        const beforeSelection = document.createRange();
        beforeSelection.selectNodeContents(startBlock);
        beforeSelection.setEnd(range.startContainer, range.startOffset);
        const startOffset =
          beforeSelection.toString().length + leadingWhitespace;
        const blockText = startBlock.textContent || "";
        const endOffset = startOffset + quote.length;
        const prefix = blockText
          .slice(Math.max(0, startOffset - 180), startOffset)
          .trim();
        const suffix = blockText.slice(endOffset, endOffset + 180).trim();
        const rects = [...range.getClientRects()].filter(
          (rect) => rect.width > 0 && rect.height > 0,
        );
        const rect = rects[0] || range.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          setSelectionAction(null);
          return;
        }
        setSelectionAction({ quote, prefix, suffix });
      }, 110);
    };

    const onSelectionChange = () => {
      if (!pointerSelecting) captureSelection();
    };
    const onPointerDown = () => {
      pointerSelecting = true;
      setSelectionAction(null);
    };
    const onPointerUp = () => {
      pointerSelecting = false;
      captureSelection();
    };
    const onKeyUp = () => captureSelection();
    const hideAction = () => setSelectionAction(null);
    document.addEventListener("selectionchange", onSelectionChange);
    root.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("pointerup", onPointerUp);
    root.addEventListener("pointercancel", onPointerUp);
    root.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", hideAction);
    window.addEventListener("scroll", hideAction, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelectionChange);
      root.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("pointerup", onPointerUp);
      root.removeEventListener("pointercancel", onPointerUp);
      root.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", hideAction);
      window.removeEventListener("scroll", hideAction);
    };
  }, [annotationEnabled, onRequestAnnotation]);

  return (
    <>
      <article
        ref={rootRef}
        className="markdown-body"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }}
      />
      {selectionAction && (
        <button
          type="button"
          className="tech-annotation-trigger"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onRequestAnnotation?.(selectionAction);
            setSelectionAction(null);
            window.getSelection()?.removeAllRanges();
          }}
          aria-label="为此处添加批注"
        >
          <MessageSquarePlus size={14} aria-hidden="true" />
          批注
        </button>
      )}
    </>
  );
}
