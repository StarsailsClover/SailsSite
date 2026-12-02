import { SiteDatabase } from "./db.js";
import { scanTechWikiPosts } from "./wiki-catalog.mjs";

const dbFile = process.env.DATABASE_PATH || "/srv/sails-site/data/site.db";
const db = new SiteDatabase(dbFile);
try {
  const summary = await scanTechWikiPosts(db, {
    force: process.argv.includes("--force"),
  });
  console.log(JSON.stringify({ at: new Date().toISOString(), ...summary }));
} finally {
  db.close();
}
