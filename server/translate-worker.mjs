// 定时翻译任务：比对中文正文 hash，变化则调用 LLM 重译 EN/KO。
import { createHash } from "node:crypto";
import { SiteDatabase } from "./db.js";
import {
  WIKI_DEFAULT_BLOCKLIST,
  resolveWikiTerms,
} from "./wiki-terms.js";

const LANGS = { en: "English", ko: "Korean" };

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function sourceHash(post) {
  return sha256(`${post.title}\n${post.description}\n${post.bodyMarkdown}`);
}

export function parseTranslationResponse(raw) {
  const text = String(raw).trim();
  const fenced = text.startsWith("```")
    ? text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]
    : null;
  const candidate = fenced || text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("llm returned no JSON object");
  const parsed = JSON.parse(candidate.slice(start, end + 1));
  for (const key of ["title", "description", "bodyMarkdown"]) {
    if (typeof parsed[key] !== "string") throw new Error(`missing ${key} in translation`);
  }
  return parsed;
}

export async function translatePost({ baseUrl, apiKey, model, post, lang, timeoutMs = 180000 }) {
  const language = LANGS[lang];
  if (!language) throw new Error(`unsupported lang ${lang}`);
  const system = [
    `You are a professional translator. Translate the article from Simplified Chinese into ${language}.`,
    "Keep Markdown structure exactly: headings, lists, tables, links, images, blockquotes and fenced code blocks.",
    "Never translate code, commands, URLs, file paths, API names, or product names that are normally kept in Latin script.",
    "Keep the author's technical tone precise and concise; do not add or remove information.",
    'Return JSON only: {"title": string, "description": string, "bodyMarkdown": string}',
  ].join(" ");
  const payload = {
    model,
    temperature: 0.2,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: JSON.stringify({
          title: post.title,
          description: post.description,
          bodyMarkdown: post.bodyMarkdown,
        }),
      },
    ],
  };
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`llm ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content ?? "";
  return parseTranslationResponse(raw);
}

async function main() {
  const baseUrl = process.env.TRANSLATE_BASE_URL || "https://api.n0th1n3ssd0ma1n.top";
  const apiKey = process.env.TRANSLATE_API_KEY || "";
  const model = process.env.TRANSLATE_MODEL || "deepseek-v4-flash";
  const dbFile = process.env.DATABASE_PATH || "/srv/sails-site/data/site.db";
  if (!apiKey) throw new Error("TRANSLATE_API_KEY is required");

  const db = new SiteDatabase(dbFile);
  const summary = { scanned: 0, translated: 0, skipped: 0, failed: 0, details: [] };
  try {
    if (db.listAllWikiTerms().length === 0) {
      try {
        const resolved = await resolveWikiTerms();
        db.replaceWikiTerms(resolved.resolved, "translate-worker");
        db.addWikiBlocklistMany(
          WIKI_DEFAULT_BLOCKLIST,
          "默认常见词保护",
          "translate-worker",
        );
        summary.details.push({
          setup: "wiki",
          ok: true,
          terms: resolved.resolved.length,
          missing: resolved.missing.length,
        });
      } catch (error) {
        summary.details.push({
          setup: "wiki",
          ok: false,
          error: String(error.message).slice(0, 160),
        });
      }
    }
    for (const post of db.listTechPostsForTranslation()) {
      summary.scanned += 1;
      const hash = sourceHash(post);
      for (const lang of Object.keys(LANGS)) {
        const existing = db.getPostTranslation(post.id, lang);
        if (existing && existing.sourceHash === hash && existing.status === "ready") {
          summary.skipped += 1;
          continue;
        }
        try {
          const translated = await translatePost({ baseUrl, apiKey, model, post, lang });
          db.upsertPostTranslation({
            postId: post.id,
            lang,
            sourceHash: hash,
            title: translated.title,
            description: translated.description,
            bodyMarkdown: translated.bodyMarkdown,
            model,
          });
          summary.translated += 1;
          summary.details.push({ post: post.id, lang, ok: true });
        } catch (error) {
          summary.failed += 1;
          summary.details.push({ post: post.id, lang, ok: false, error: String(error.message).slice(0, 160) });
        }
      }
    }
  } finally {
    db.close();
  }
  console.log(JSON.stringify({ at: new Date().toISOString(), model, ...summary }));
}

if (process.argv[1] && process.argv[1].endsWith("translate-worker.mjs")) {
  main().catch((error) => {
    console.error(JSON.stringify({ error: String(error.message) }));
    process.exit(1);
  });
}
