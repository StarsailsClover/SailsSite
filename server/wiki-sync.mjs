import { SiteDatabase } from "./db.js";
import { scanTechWikiPosts } from "./wiki-catalog.mjs";

const dbFile = process.env.DATABASE_PATH || "/srv/sails-site/data/site.db";
const db = new SiteDatabase(dbFile);
try {
  const baseUrl =
    process.env.TRANSLATE_BASE_URL || "https://api.n0th1n3ssd0ma1n.top";
  const apiKey = process.env.TRANSLATE_API_KEY || "";
  const model = process.env.TRANSLATE_MODEL || "deepseek-v4-flash";
  const summary = await scanTechWikiPosts(db, {
    force: process.argv.includes("--force"),
    llm: apiKey ? { baseUrl, apiKey, model } : null,
  });
  console.log(JSON.stringify({ at: new Date().toISOString(), ...summary }));
} finally {
  db.close();
}
