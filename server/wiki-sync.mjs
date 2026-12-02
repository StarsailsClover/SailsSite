import { SiteDatabase } from "./db.js";
import {
  WIKI_DEFAULT_BLOCKLIST,
  resolveWikiTerms,
} from "./wiki-terms.js";

const dbFile = process.env.DATABASE_PATH || "/srv/sails-site/data/site.db";
const db = new SiteDatabase(dbFile);
try {
  const resolved = await resolveWikiTerms();
  const merged = new Map(
    db.listAllWikiTerms().map((item) => [item.term, item]),
  );
  for (const item of resolved.resolved) merged.set(item.term, item);
  const terms = db.replaceWikiTerms(
    [...merged.values()],
    "wiki-sync",
  );
  const blocklist = db.addWikiBlocklistMany(
    WIKI_DEFAULT_BLOCKLIST,
    "默认常见词保护",
    "wiki-sync",
  );
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      terms: terms.length,
      blocklist: blocklist.length,
      missing: resolved.missing,
    }),
  );
} finally {
  db.close();
}
