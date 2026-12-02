import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { SiteDatabase } from "./db.js";
import {
  scanTechWikiPosts,
  stripMarkdownForWikiScan,
} from "./wiki-catalog.mjs";

test("wiki scanner matches broad catalog titles and applies denylist", async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "sails-wiki-catalog-"));
  const db = new SiteDatabase(path.join(temp, "site.db"));
  const dump = path.join(temp, "titles.gz");
  writeFileSync(
    dump,
    gzipSync(Buffer.from("超橢圓\n貝塞爾曲線\n系統\n", "utf8")),
  );
  const post = db.createPost(
    {
      title: "Wiki scan",
      slug: "wiki-scan",
      bodyMarkdown: "超椭圆与贝塞尔曲线都属于系统设计里的几何问题。",
      status: "published",
    },
    "tester",
    "tech",
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (!url.includes("wikipedia.org/w/api.php")) {
      throw new Error(`unexpected fetch ${url}`);
    }
    return new Response(
      JSON.stringify({
        query: {
          pages: [
            { pageid: 101, title: "超橢圓", pageprops: {} },
            { pageid: 102, title: "貝茲曲線", pageprops: {} },
          ],
          redirects: [
            { from: "貝塞爾曲線", to: "貝茲曲線" },
          ],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  try {
    const summary = await scanTechWikiPosts(db, {
      cachePath: dump,
      minimumTitleDumpBytes: 10,
      force: true,
    });
    assert.equal(summary.scanned, 1);
    assert.ok(summary.resolved >= 2);
    const terms = db.listPostWikiTerms(post.id);
    assert.ok(terms.some((item) => item.term === "超椭圆"));
    assert.ok(terms.some((item) => item.term === "贝塞尔曲线"));
    assert.equal(terms.some((item) => item.term === "系统"), false);
    assert.equal(new Set(terms.map((item) => item.pageTitle)).size, terms.length);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
    rmSync(temp, { recursive: true, force: true });
  }
});

test("wiki scanner strips code and Markdown links before matching", () => {
  const text = stripMarkdownForWikiScan(
    "# 标题\n\n正文 [超椭圆](https://example.com)。\n\n```ts\nconst 系统 = 1;\n```",
  );
  assert.match(text, /超椭圆/);
  assert.doesNotMatch(text, /https:\/\/example/);
  assert.doesNotMatch(text, /const 系统/);
});
