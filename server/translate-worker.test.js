import assert from "node:assert/strict";
import test from "node:test";
import { parseTranslationResponse } from "./translate-worker.mjs";

test("translation parser ignores code fences inside bodyMarkdown", () => {
  const raw = JSON.stringify({
    title: "Title",
    description: "Description",
    bodyMarkdown: "```ts\nconst answer = 42;\n```",
  });
  const parsed = parseTranslationResponse(raw);
  assert.equal(parsed.title, "Title");
  assert.match(parsed.bodyMarkdown, /```ts/);
});

test("translation parser accepts an outer JSON code fence", () => {
  const raw = `\`\`\`json\n${JSON.stringify({
    title: "标题",
    description: "",
    bodyMarkdown: "正文",
  })}\n\`\`\``;
  assert.equal(parseTranslationResponse(raw).title, "标题");
});
