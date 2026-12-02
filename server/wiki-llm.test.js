import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { SiteDatabase } from "./db.js";
import { scanTechWikiPosts } from "./wiki-catalog.mjs";
import { parseWikiCandidateResponse } from "./wiki-llm.mjs";

test("wiki LLM parser accepts fenced JSON and deduplicates terms", () => {
  const raw = `\`\`\`json
  {
    "terms": [
      {"term": "超椭圆", "pageTitleHint": "超橢圓"},
      {"term": "超椭圆", "pageTitleHint": "超橢圓"},
      {"term": "CSS", "pageTitle": "CSS"}
    ]
  }
  \`\`\``;
  assert.deepEqual(parseWikiCandidateResponse(raw), [
    { term: "超椭圆", pageTitleHint: "超橢圓" },
    { term: "CSS", pageTitleHint: "CSS" },
  ]);
});

test("LLM Wiki discovery is validated through MediaWiki and denylist", async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "sails-wiki-llm-"));
  const db = new SiteDatabase(path.join(temp, "site.db"));
  const dump = path.join(temp, "titles.gz");
  writeFileSync(dump, gzipSync(Buffer.from("无匹配标题\n", "utf8")));
  const post = db.createPost(
    {
      title: "LLM Wiki",
      slug: "llm-wiki",
      bodyMarkdown:
        "克劳德·香农提出信息熵。CSS 负责网页样式，系统只是常见词。",
      status: "published",
    },
    "tester",
    "tech",
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/v1/chat/completions")) {
      const request = JSON.parse(String(options.body || "{}"));
      assert.equal(request.model, "wiki-test-model");
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  terms: [
                    {
                      term: "克劳德·香农",
                      pageTitleHint: "克勞德·香農",
                    },
                    { term: "信息熵", pageTitleHint: "熵 (信息论)" },
                    { term: "CSS", pageTitleHint: "CSS" },
                    { term: "系统", pageTitleHint: "系统" },
                    { term: "三层", pageTitleHint: "三層" },
                    { term: "Canvas", pageTitleHint: "Canvas2" },
                    { term: "材料", pageTitleHint: "材料" },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.hostname === "zh.wikipedia.org") {
      return new Response(
        JSON.stringify({
          query: {
            pages: [
              { pageid: 201, title: "克勞德·香農", pageprops: {} },
              { pageid: 202, title: "熵 (信息论)", pageprops: {} },
              { pageid: 203, title: "CSS", pageprops: {} },
              { pageid: 204, title: "三層", pageprops: {} },
              { pageid: 205, title: "Canvas2", pageprops: {} },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`unexpected fetch ${url}`);
  };

  try {
    const summary = await scanTechWikiPosts(db, {
      cachePath: dump,
      minimumTitleDumpBytes: 1,
      force: true,
      llm: {
        baseUrl: "https://llm.example.test",
        apiKey: "test-key",
        model: "wiki-test-model",
      },
    });
    assert.equal(summary.llmEnabled, true);
    assert.equal(summary.llmExtracted, 3);
    assert.equal(summary.llmResolved, 3);
    assert.equal(summary.llmLinks, 3);
    const terms = db.listPostWikiTerms(post.id);
    assert.deepEqual(
      terms.map((item) => item.term).sort(),
      ["CSS", "信息熵", "克劳德·香农"].sort(),
    );
    assert.equal(terms.some((item) => item.term === "系统"), false);
    assert.equal(terms.some((item) => item.term === "三层"), false);
    assert.equal(terms.some((item) => item.term === "Canvas"), false);
    assert.equal(terms.some((item) => item.term === "材料"), false);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
