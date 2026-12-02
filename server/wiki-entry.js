import * as OpenCC from "opencc-js";

const USER_AGENT =
  "SailsSiteWikiEntry/1 (https://sails.oxygenai.top; contact@oxygenai.top)";
const CACHE_MS = 7 * 24 * 3_600_000;
const LICENSE_NAME = "CC BY-SA 4.0";
const LICENSE_URL = "https://creativecommons.org/licenses/by-sa/4.0/";
const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });

function cleanText(value, maximum = 8000) {
  return String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maximum);
}

export async function fetchWikiEntry(pageTitle) {
  const title = String(pageTitle || "").trim();
  if (!title || title.length > 120) throw new Error("invalid wiki title");
  const url =
    `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Accept-Language": "zh-CN",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`wiki summary ${response.status}`);
  const data = await response.json();
  const sourceUrl = data?.content_urls?.desktop?.page || "";
  if (!data?.title || !sourceUrl) throw new Error("wiki summary incomplete");
  const now = Date.now();
  return {
    pageTitle: data.title,
    displayTitle: cleanText(toSimplified(data.title), 120),
    description: cleanText(toSimplified(data.description || ""), 500),
    extract: cleanText(toSimplified(data.extract || ""), 8000),
    thumbnailUrl: String(data?.thumbnail?.source || "").slice(0, 2000),
    sourceUrl,
    licenseName: LICENSE_NAME,
    licenseUrl: LICENSE_URL,
    fetchedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + CACHE_MS).toISOString(),
  };
}

export async function loadWikiEntry(
  db,
  pageTitle,
  { refresh = false, maxAgeMs = CACHE_MS } = {},
) {
  const cached = db.getWikiEntry(pageTitle);
  const fresh =
    cached &&
    Date.now() - new Date(cached.fetchedAt).getTime() < maxAgeMs;
  if (cached && fresh && !refresh) return cached;
  try {
    return db.upsertWikiEntry(await fetchWikiEntry(pageTitle));
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}
