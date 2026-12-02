export const WIKI_LLM_PROMPT_VERSION = "2";

const MAX_CANDIDATES = 14;
const MAX_ARTICLE_CHARS = 60_000;

function candidateText(value) {
  return String(value || "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseWikiCandidateResponse(raw) {
  const text = String(raw || "").trim();
  const fenced = text.startsWith("```")
    ? text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]
    : null;
  const candidate = fenced || text;
  const objectStart = candidate.indexOf("{");
  const arrayStart = candidate.indexOf("[");
  let jsonText = candidate;
  if (objectStart >= 0 && (arrayStart < 0 || objectStart < arrayStart)) {
    const end = candidate.lastIndexOf("}");
    if (end > objectStart) jsonText = candidate.slice(objectStart, end + 1);
  } else if (arrayStart >= 0) {
    const end = candidate.lastIndexOf("]");
    if (end > arrayStart) jsonText = candidate.slice(arrayStart, end + 1);
  }
  const parsed = JSON.parse(jsonText);
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.terms)
      ? parsed.terms
      : [];
  const unique = new Map();
  for (const item of items) {
    const term = candidateText(
      typeof item === "string" ? item : item?.term,
    ).slice(0, 48);
    if (term.length < 2) continue;
    const pageTitleHint = candidateText(
      typeof item === "object" && item
        ? item.pageTitleHint || item.pageTitle || item.page_title || term
        : term,
    ).slice(0, 120);
    const key = term.toLocaleLowerCase("zh-CN");
    if (!unique.has(key)) {
      unique.set(key, { term, pageTitleHint: pageTitleHint || term });
    }
    if (unique.size >= MAX_CANDIDATES) break;
  }
  return [...unique.values()];
}

export async function extractWikiCandidatesWithLlm({
  baseUrl,
  apiKey,
  model,
  post,
  plainText,
  blockedTerms = [],
  timeoutMs = 120_000,
}) {
  if (!baseUrl || !apiKey || !model) {
    throw new Error("LLM Wiki extraction is not configured");
  }
  const system = [
    "You identify Chinese Wikipedia entities in technical blog articles.",
    "Only select specific, encyclopedic subjects: named products, people, organizations, works, programming languages, protocols, standards, algorithms, technologies, mathematical concepts, or established design/scientific concepts likely to have a Chinese Wikipedia entry.",
    "Reject generic nouns, UI labels, ordinary verbs/adjectives, local article jargon, headings, code identifiers, file paths, numbers, and phrases whose meaning only makes sense inside this article.",
    "Each term must be an exact substring of the supplied article text. Prefer the shortest complete surface form.",
    "pageTitleHint must be the most likely canonical Chinese Wikipedia title and may be Traditional Chinese.",
    "Do not include a term when no plausible Wikipedia entry exists.",
    `Return at most ${MAX_CANDIDATES} candidates.`,
    'Return JSON only: {"terms":[{"term":"exact article text","pageTitleHint":"Wikipedia title"}]}',
  ].join(" ");
  const payload = {
    model,
    temperature: 0,
    max_tokens: 6000,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: JSON.stringify({
          title: post.title,
          description: post.description || "",
          articleText: String(plainText || "").slice(0, MAX_ARTICLE_CHARS),
          forbiddenTerms: blockedTerms.slice(0, 160),
        }),
      },
    ],
  };

  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(
        `${baseUrl.replace(/\/$/, "")}/v1/chat/completions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (!response.ok) {
        throw new Error(
          `llm ${response.status}: ${(await response.text()).slice(0, 200)}`,
        );
      }
      const data = await response.json();
      const raw = data?.choices?.[0]?.message?.content ?? "";
      return parseWikiCandidateResponse(raw);
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
    }
  }
  throw lastError || new Error("LLM Wiki extraction failed");
}
