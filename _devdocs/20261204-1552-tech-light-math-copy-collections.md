# Tech Light Mode, Math, Code Copy, and Collections

Request time: 2026-12-04 15:52 HKT

## Goals

- Audit and fix light-mode foreground colors across technical-site pages.
- Render inline and display LaTeX with local KaTeX in both server and client
  Markdown pipelines.
- Keep code-block copy controls pinned to the visible top-right corner while the
  code body scrolls horizontally.
- Expose article collections on technical pages and inside article detail pages.

## Constraints

- Keep formulas out of code spans and fenced code blocks.
- Do not introduce a second UI component framework.
- Preserve existing dark-mode rendering and CSP-safe local assets.
- Keep personal-site routes and README unchanged.

## ToDo

- [x] Add KaTeX rendering and sanitization contract.
- [x] Fix code-copy positioning and light-mode styles.
- [x] Add collection API data to post detail.
- [x] Add collection cards/detail links and article membership display.
- [x] Run contrast sweep on all tech routes.
- [x] Run tests, build, deploy, browser regression and CI.

## Verification

- KaTeX supports `$...$`, `$$...$$`, `\(...\)`, and `\[...\]`; inline and
  fenced code remain literal.
- Server tests: 10/10 passed.
- Playwright light-mode audit: 0 failures on `/`, `/articles`, article detail,
  `/archive`, `/tags`, `/wiki`, `/works`, `/about`, and collection detail.
- Code copy control stays at the same viewport x-coordinate after the code
  body scrolls horizontally, with z-index 3.
- Article API includes published collection membership; article header links
  to `/collections/:slug`, and Works/Home cards use the same detail route.
- Article listing now also exposes published collection cards.
- The existing `浅谈交互设计` collection (2 posts) was published from the admin
  workspace; public detail and article membership are live.
- API `bodyHtml` is rendered from the current Markdown pipeline on read, so
  existing posts and feed consumers receive KaTeX output without being edited.
- Desktop and narrow-screen regressions passed with zero contrast failures;
  the article exposes 11 inline KaTeX nodes and 4 display nodes.
- A 390px touch-width check confirmed a 120px horizontally scrollable code
  block keeps the copy control at the same x-coordinate; `z-index: 4`.
- Server tests: 10/10 passed. TypeScript build and ESLint passed.
- Source commit: `09bb96565beea30c05c5ca31f5fd888268be5b9b`.
- CI: run `47301312277`, success.
- LAX release: `/srv/sails-site/releases/20261204T085313Z`.
- Browser evidence:
  `C:\Users\Sails\.qa-playwright\sails-light-audit-20261204T165344-1440x950`
  and
  `C:\Users\Sails\.qa-playwright\sails-light-audit-20261204T165429-390x844`.
