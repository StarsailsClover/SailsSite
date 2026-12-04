import assert from "node:assert/strict";
import test from "node:test";
import { renderMarkdown } from "./content.js";

test("Markdown renders inline and display math but ignores code", () => {
  const html = renderMarkdown(
    [
      "行内 $E = mc^2$ 公式。",
      "",
      "$$",
      "\\int_0^1 x^2 \\, dx",
      "$$",
      "",
      "`$inline_code$`",
      "",
      "```md",
      "$fenced_code$",
      "```",
    ].join("\n"),
  );
  assert.match(html, /class="katex"/);
  assert.match(html, /class="katex-display"/);
  assert.match(html, /\$inline_code\$/);
  assert.match(html, /\$fenced_code\$/);
  assert.doesNotMatch(html, /sails-math-placeholder/);
});

test("Markdown supports bracket and parenthesis math delimiters", () => {
  const html = renderMarkdown(
    "Text \\(a+b\\) and\n\n\\[\n\\frac{a}{b}\n\\]",
  );
  assert.equal((html.match(/class="katex"/g) || []).length, 2);
  assert.match(html, /class="katex-display"/);
});
