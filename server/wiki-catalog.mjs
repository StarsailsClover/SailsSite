import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import * as OpenCC from "opencc-js";
import {
  extractWikiCandidatesWithLlm,
  WIKI_LLM_PROMPT_VERSION,
} from "./wiki-llm.mjs";
import { WIKI_DEFAULT_BLOCKLIST } from "./wiki-terms.js";

const WIKI_API = "https://zh.wikipedia.org/w/api.php";
const TITLE_DUMP_URL =
  process.env.WIKI_TITLE_DUMP_URL ||
  "https://dumps.wikimedia.org/zhwiki/latest/zhwiki-latest-all-titles-in-ns0.gz";
const USER_AGENT =
  "SailsSiteWikiCatalog/1 (https://sails.oxygenai.top; contact@oxygenai.top)";
const DEFAULT_CACHE_HOURS = 24 * 7;
const MAX_CANDIDATES = 1200;
const MAX_LINKS = 16;
const MAX_LLM_SEARCHES = 24;
const WIKI_SCAN_VERSION = "5";

const toTraditional = OpenCC.Converter({ from: "cn", to: "tw" });
const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function cjkCount(value) {
  return (String(value).match(/[\u3400-\u9fff]/g) || []).length;
}

function normalizeTitle(value) {
  return String(value || "")
    .replaceAll("_", " ")
    .replace(/\s+/g, " ")
    .trim();
}

function acceptableTitle(title) {
  const value = normalizeTitle(title);
  if (value.length < 2 || value.length > 48) return false;
  if (/[()（）[\]{}|<>#]/.test(value)) return false;
  if (/消歧义|列表/.test(value)) return false;
  if (/^\d{4}(?:年|\s|$)/.test(value)) return false;
  const han = cjkCount(value);
  if (han === 0 && value.length < 3) return false;
  if (han > 0 && han < 2) return false;
  if (!/[\p{L}\p{N}+#./ -]/u.test(value)) return false;
  return true;
}

function normalizedMeaning(value) {
  return toSimplified(normalizeTitle(value))
    .toLocaleLowerCase("zh-CN")
    .replace(/[\s·,，。.:：;；!?！？'"“”‘’\-_/\\]/g, "");
}

function latinTokens(value) {
  return (
    normalizeTitle(
      String(value || "").replace(/\s*[(（][^)）]*[)）]\s*$/g, ""),
    )
      .toLocaleLowerCase("en-US")
      .match(/[a-z0-9]+/g) || []
  );
}

function semanticallyRelated(term, pageTitle) {
  const left = normalizedMeaning(term);
  const right = normalizedMeaning(
    String(pageTitle || "").replace(/\s*[(（][^)）]*[)）]\s*$/g, ""),
  );
  if (!left || !right) return false;
  if (left === right || left.includes(right) || right.includes(left)) return true;

  const leftHasHan = cjkCount(left) > 0;
  const rightHasHan = cjkCount(right) > 0;
  if (!leftHasHan && !rightHasHan) {
    const leftTokens = latinTokens(term);
    const rightTokens = latinTokens(pageTitle);
    if (leftTokens.length === 0 || rightTokens.length === 0) return false;
    return rightTokens.some(
      (_token, index) =>
        leftTokens.every(
          (leftToken, offset) => rightTokens[index + offset] === leftToken,
        ),
    );
  }
  if (leftHasHan !== rightHasHan) return false;

  const characters = new Set([...left]);
  const overlap = [...new Set([...right])].filter((character) =>
    characters.has(character),
  ).length;
  return overlap / Math.min(new Set([...left]).size, new Set([...right]).size) >= 0.6;
}

export function stripMarkdownForWikiScan(source) {
  return String(source || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[>\s]*/gm, "")
    .replace(/[*~]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

class SuffixAutomaton {
  constructor(text) {
    this.next = [new Map()];
    this.link = [-1];
    this.maxLength = [0];
    this.last = 0;
    for (const character of text) this.extend(character);
  }

  extend(character) {
    const current = this.next.length;
    this.next.push(new Map());
    this.maxLength.push(this.maxLength[this.last] + 1);
    this.link.push(0);

    let cursor = this.last;
    while (cursor !== -1 && !this.next[cursor].has(character)) {
      this.next[cursor].set(character, current);
      cursor = this.link[cursor];
    }
    if (cursor === -1) {
      this.link[current] = 0;
      this.last = current;
      return;
    }

    const target = this.next[cursor].get(character);
    if (this.maxLength[cursor] + 1 === this.maxLength[target]) {
      this.link[current] = target;
      this.last = current;
      return;
    }

    const clone = this.next.length;
    this.next.push(new Map(this.next[target]));
    this.maxLength.push(this.maxLength[cursor] + 1);
    this.link.push(this.link[target]);
    while (cursor !== -1 && this.next[cursor].get(character) === target) {
      this.next[cursor].set(character, clone);
      cursor = this.link[cursor];
    }
    this.link[target] = clone;
    this.link[current] = clone;
    this.last = current;
  }

  contains(value) {
    let state = 0;
    for (const character of value) {
      const next = this.next[state].get(character);
      if (next === undefined) return false;
      state = next;
    }
    return true;
  }
}

export async function ensureWikiTitleDump({
  cachePath,
  maxAgeHours = DEFAULT_CACHE_HOURS,
  url = TITLE_DUMP_URL,
  minimumBytes = 1_000_000,
} = {}) {
  if (!cachePath) throw new Error("Wiki title dump cache path is required");
  await mkdir(path.dirname(cachePath), { recursive: true });
  const maxAgeMs = Math.max(1, Number(maxAgeHours) || DEFAULT_CACHE_HOURS) * 3_600_000;
  let cached = null;
  try {
    cached = await stat(cachePath);
  } catch {
    cached = null;
  }
  if (cached && Date.now() - cached.mtimeMs < maxAgeMs && cached.size > minimumBytes) {
    return {
      path: cachePath,
      version: `${Math.round(cached.mtimeMs)}-${cached.size}`,
      stale: false,
    };
  }

  const temporary = `${cachePath}.tmp-${process.pid}`;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok || !response.body) {
      throw new Error(`title dump ${response.status}`);
    }
    await pipeline(
      Readable.fromWeb(response.body),
      createWriteStream(temporary, { mode: 0o600 }),
    );
    const downloaded = await stat(temporary);
    if (downloaded.size < minimumBytes) {
      throw new Error(`title dump too small: ${downloaded.size}`);
    }
    await rename(temporary, cachePath);
    const fresh = await stat(cachePath);
    return {
      path: cachePath,
      version: `${Math.round(fresh.mtimeMs)}-${fresh.size}`,
      stale: false,
    };
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    if (cached?.size > minimumBytes) {
      return {
        path: cachePath,
        version: `${Math.round(cached.mtimeMs)}-${cached.size}`,
        stale: true,
        warning: String(error?.message || error),
      };
    }
    throw error;
  }
}

function validCandidateTerm(term) {
  const value = String(term || "").trim();
  if (!value || value.length < 2 || value.length > 48) return false;
  if (!/[\p{L}\p{N}+#./&'’·() -]/u.test(value)) return false;
  if (
    /^[一二三四五六七八九十百千万亿两0-9]+(?:层|种|个|项|条|段|步|类|方面|部分)$/u.test(
      value,
    )
  ) {
    return false;
  }
  return cjkCount(value) >= 2 || (cjkCount(value) === 0 && value.length >= 3);
}

function findOccurrences(text, term) {
  const haystack = text.toLocaleLowerCase("en-US");
  const needle = term.toLocaleLowerCase("en-US");
  if (!needle) return [];
  const occurrences = [];
  let cursor = 0;
  while (occurrences.length < 8) {
    const index = haystack.indexOf(needle, cursor);
    if (index < 0) break;
    if (/^[\x20-\x7e]+$/.test(term)) {
      const before = index > 0 ? text[index - 1] : "";
      const after = text[index + term.length] || "";
      if (/[A-Za-z0-9_]/.test(before) || /[A-Za-z0-9_]/.test(after)) {
        cursor = index + 1;
        continue;
      }
    }
    occurrences.push(index);
    cursor = index + Math.max(1, term.length);
  }
  return occurrences;
}

async function queryTitles(titles) {
  const url = new URL(WIKI_API);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("converttitles", "1");
  url.searchParams.set("redirects", "1");
  url.searchParams.set("prop", "pageprops");
  url.searchParams.set("titles", titles.join("|"));
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`wiki api ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
      }
    }
  }
  throw lastError;
}

async function searchBestPage(query) {
  const url = new URL(WIKI_API);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", query);
  url.searchParams.set("gsrnamespace", "0");
  url.searchParams.set("gsrlimit", "4");
  url.searchParams.set("prop", "pageprops");
  url.searchParams.set("redirects", "1");
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`wiki search ${response.status}`);
      const data = await response.json();
      const pages = [...(data?.query?.pages || [])].sort(
        (left, right) => Number(left.index || 0) - Number(right.index || 0),
      );
      for (const page of pages) {
        if (
          page.missing ||
          page.pageprops?.disambiguation !== undefined ||
          !semanticallyRelated(query, page.title)
        ) {
          continue;
        }
        return page;
      }
      return null;
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
      }
    }
  }
  throw lastError;
}

function resolveTitleChain(title, mappings) {
  let current = title;
  for (let depth = 0; depth < 8; depth += 1) {
    const next =
      mappings.normalized.get(current) ||
      mappings.converted.get(current) ||
      mappings.redirects.get(current);
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

async function resolveCandidates(candidates, { searchFallback = false } = {}) {
  const resolved = [];
  const errors = [];
  const resolvedIndexes = new Set();
  const candidateIndexes = new Map(
    candidates.map((candidate, index) => [candidate, index]),
  );
  for (let index = 0; index < candidates.length; index += 40) {
    const batch = candidates.slice(index, index + 40);
    try {
      const data = await queryTitles(batch.map((item) => item.pageTitleHint));
      const query = data?.query || {};
      const mappings = {
        normalized: new Map((query.normalized || []).map((item) => [item.from, item.to])),
        converted: new Map((query.converted || []).map((item) => [item.from, item.to])),
        redirects: new Map((query.redirects || []).map((item) => [item.from, item.to])),
      };
      const pages = new Map(
        (query.pages || []).map((page) => [page.title, page]),
      );
      for (const candidate of batch) {
        const finalTitle = resolveTitleChain(candidate.pageTitleHint, mappings);
        const page = pages.get(finalTitle);
        const allowLlmAlias =
          candidate.sources?.has?.("llm") &&
          (cjkCount(candidate.term) > 0) !== (cjkCount(page?.title || "") > 0);
        if (
          !page ||
          page.missing ||
          page.pageprops?.disambiguation !== undefined ||
          (!allowLlmAlias && !semanticallyRelated(candidate.term, page.title))
        ) {
          continue;
        }
        resolved.push({
          ...candidate,
          pageTitle: page.title,
          pageId: page.pageid ?? null,
        });
        resolvedIndexes.add(candidateIndexes.get(candidate));
      }
    } catch (error) {
      errors.push({
        from: batch[0]?.pageTitleHint || "",
        error: String(error?.message || error).slice(0, 160),
      });
    }
  }
  if (searchFallback) {
    const unresolved = candidates
      .filter(
        (candidate, index) =>
          !resolvedIndexes.has(index) && candidate.sources?.has?.("llm"),
      )
      .slice(0, MAX_LLM_SEARCHES);
    for (const candidate of unresolved) {
      try {
        const page = await searchBestPage(candidate.term);
        if (!page) continue;
        resolved.push({
          ...candidate,
          pageTitle: page.title,
          pageId: page.pageid ?? null,
        });
      } catch (error) {
        errors.push({
          from: `search:${candidate.term}`,
          error: String(error?.message || error).slice(0, 160),
        });
      }
    }
  }
  return { resolved, errors };
}

function pickTermsForPost(post, candidates) {
  const possible = [];
  for (const candidate of candidates) {
    const occurrences = findOccurrences(post.plainText, candidate.term);
    if (occurrences.length === 0) continue;
    possible.push({
      ...candidate,
      occurrences,
      score:
        cjkCount(candidate.term) * 100 +
        candidate.term.length * 10 +
        Math.min(occurrences.length, 5),
    });
  }
  possible.sort(
    (left, right) =>
      right.term.length - left.term.length ||
      right.score - left.score ||
      left.term.localeCompare(right.term, "zh-CN"),
  );

  const maxLinks = Math.min(
    MAX_LINKS,
    Math.max(4, Math.ceil(post.plainText.length / 1000) * 6),
  );
  const occupied = [];
  const selected = [];
  const pages = new Set();
  for (const candidate of possible) {
    if (selected.length >= maxLinks) break;
    if (pages.has(candidate.pageTitle)) continue;
    const position = candidate.occurrences.find((start) => {
      const end = start + candidate.term.length;
      return !occupied.some((span) => start < span.end && end > span.start);
    });
    if (position === undefined) continue;
    occupied.push({
      start: position,
      end: position + candidate.term.length,
    });
    pages.add(candidate.pageTitle);
    const displayTerm = post.plainText.slice(
      position,
      position + candidate.term.length,
    );
    selected.push({
      term: displayTerm,
      pageTitle: candidate.pageTitle,
      pageId: candidate.pageId,
      position,
      priority: candidate.term.length,
      source: candidate.sources?.has?.("llm")
        ? "llm"
        : candidate.sources?.has?.("catalog")
          ? "catalog"
          : "",
    });
  }
  selected.sort((left, right) => left.position - right.position);
  return selected;
}

export async function scanTechWikiPosts(
  db,
  {
    cachePath = process.env.WIKI_TITLE_DUMP_PATH ||
      path.resolve(process.env.DATABASE_PATH
        ? path.dirname(process.env.DATABASE_PATH)
        : path.join(process.cwd(), "data"), "zhwiki-all-titles.gz"),
    maxAgeHours = Number(process.env.WIKI_TITLE_CACHE_HOURS) || DEFAULT_CACHE_HOURS,
    minimumTitleDumpBytes = 1_000_000,
    force = false,
    llm = null,
  } = {},
) {
  db.addWikiBlocklistMany(
    WIKI_DEFAULT_BLOCKLIST,
    "默认常见词保护",
    "wiki-scanner",
  );
  const dump = await ensureWikiTitleDump({
    cachePath,
    maxAgeHours,
    minimumBytes: minimumTitleDumpBytes,
  });
  const blocked = new Set(
    db.listWikiBlocklist().map((item) => item.term.toLocaleLowerCase("zh-CN")),
  );
  const blocklistVersion = sha256(
    [...blocked].sort((left, right) => left.localeCompare(right, "zh-CN")).join("\n"),
  );
  const llmModel = String(llm?.model || "").trim();
  const llmEnabled = Boolean(
    llm?.baseUrl && llm?.apiKey && llmModel,
  );
  const llmVersion = llmEnabled
    ? `${WIKI_SCAN_VERSION}:${llmModel}:${WIKI_LLM_PROMPT_VERSION}`
    : `${WIKI_SCAN_VERSION}:catalog-only`;
  const posts = db.listTechPostsForWikiScan();
  const prepared = [];
  for (const post of posts) {
    const plainText = stripMarkdownForWikiScan(post.bodyMarkdown);
    const bodyHash = sha256(plainText);
    const scanKey = sha256(
      `${dump.version}\n${blocklistVersion}\n${llmVersion}\n${bodyHash}`,
    );
    const previous = db.getPostWikiScan(post.id);
    if (
      !force &&
      previous &&
      previous.sourceHash === scanKey &&
      previous.status === "ready"
    ) {
      continue;
    }
    prepared.push({
      ...post,
      plainText,
      scanKey,
      automaton: new SuffixAutomaton(
        toTraditional(plainText).toLocaleLowerCase("en-US"),
      ),
    });
  }

  const summary = {
    scanned: prepared.length,
    skipped: posts.length - prepared.length,
    candidates: 0,
    resolved: 0,
    links: 0,
    titleDumpStale: dump.stale,
    errors: [],
    llmEnabled,
    llmExtracted: 0,
    llmResolved: 0,
    llmLinks: 0,
  };
  if (prepared.length === 0) return summary;

  const candidateMap = new Map();
  const mergeCandidate = ({
    term: rawTerm,
    pageTitleHint: rawPageTitle,
    postIds,
    source,
  }) => {
    const term = normalizeTitle(rawTerm);
    const pageTitleHint = normalizeTitle(rawPageTitle || term);
    if (
      !term ||
      !pageTitleHint ||
      !validCandidateTerm(term) ||
      blocked.has(term.toLocaleLowerCase("zh-CN"))
    ) {
      return false;
    }
    const key = toSimplified(term).toLocaleLowerCase("zh-CN");
    const existing = candidateMap.get(key);
    if (existing) {
      for (const postId of postIds) existing.postIds.add(postId);
      existing.sources.add(source);
      if (source === "llm") existing.pageTitleHint = pageTitleHint;
      return true;
    }
    candidateMap.set(key, {
      term,
      pageTitleHint,
      postIds: new Set(postIds),
      sources: new Set([source]),
      priority: cjkCount(term) * 100 + term.length,
    });
    return true;
  };

  if (llmEnabled) {
    for (const post of prepared) {
      try {
        const extracted = await extractWikiCandidatesWithLlm({
          baseUrl: llm.baseUrl,
          apiKey: llm.apiKey,
          model: llmModel,
          post,
          plainText: post.plainText,
          blockedTerms: [...blocked],
        });
        for (const item of extracted) {
          const occurrences = findOccurrences(post.plainText, item.term);
          if (occurrences.length === 0) continue;
          const surfaceTerm = post.plainText.slice(
            occurrences[0],
            occurrences[0] + item.term.length,
          );
          if (
            mergeCandidate({
              term: surfaceTerm,
              pageTitleHint: item.pageTitleHint,
              postIds: [post.id],
              source: "llm",
            })
          ) {
            summary.llmExtracted += 1;
          }
        }
      } catch (error) {
        summary.errors.push({
          from: `llm:${post.slug}`,
          error: String(error?.message || error).slice(0, 160),
        });
      }
    }
  }

  const lines = readline.createInterface({
    input: createReadStream(dump.path).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  for await (const rawLine of lines) {
    const pageTitleHint = normalizeTitle(rawLine);
    if (!acceptableTitle(pageTitleHint)) continue;
    const key = pageTitleHint.toLocaleLowerCase("en-US");
    const matches = prepared.filter((post) => post.automaton.contains(key));
    if (matches.length === 0) continue;
    const term = normalizeTitle(toSimplified(pageTitleHint));
    if (!validCandidateTerm(term)) continue;
    if (llmEnabled && term.length < 3) continue;
    const normalizedTerm = term.toLocaleLowerCase("zh-CN");
    if (blocked.has(normalizedTerm)) continue;
    mergeCandidate({
      term,
      pageTitleHint,
      postIds: matches.map((post) => post.id),
      source: "catalog",
    });
  }

  const candidates = [...candidateMap.values()]
    .sort(
      (left, right) =>
        right.priority - left.priority ||
        left.term.localeCompare(right.term, "zh-CN"),
    )
    .slice(0, MAX_CANDIDATES);
  summary.candidates = candidates.length;
  const resolution = await resolveCandidates(candidates, {
    searchFallback: llmEnabled,
  });
  summary.resolved = resolution.resolved.length;
  summary.llmResolved = resolution.resolved.filter((candidate) =>
    candidate.sources?.has?.("llm"),
  ).length;
  summary.errors.push(...resolution.errors);
  const scanStatus = resolution.errors.length > 0 ? "partial" : "ready";

  for (const post of prepared) {
    const postCandidates = resolution.resolved.filter((candidate) =>
      candidate.postIds.has(post.id),
    );
    const selected = pickTermsForPost(post, postCandidates);
    db.replacePostWikiTerms(post.id, selected, "wiki-scanner");
    db.setPostWikiScan(
      post.id,
      post.scanKey,
      scanStatus,
      resolution.errors.map((item) => item.error).join("; "),
    );
    summary.links += selected.length;
    summary.llmLinks += selected.filter(
      (candidate) => candidate.source === "llm",
    ).length;
  }
  db.audit("wiki.scan", "wiki-scanner", {
    scanned: summary.scanned,
    candidates: summary.candidates,
    resolved: summary.resolved,
    links: summary.links,
    llmEnabled: summary.llmEnabled,
    llmExtracted: summary.llmExtracted,
    llmResolved: summary.llmResolved,
    llmLinks: summary.llmLinks,
  });
  return summary;
}
