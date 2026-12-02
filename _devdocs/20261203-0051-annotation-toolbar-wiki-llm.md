# Annotation Toolbar Polish and LLM Wiki Discovery

Request time: 2026-12-03 00:51 HKT

## Goals

- Replace the current floating annotation action with a compact, stable
  selection toolbar that anchors near the selection start, stays inside the
  viewport, avoids covering text, and meets mobile touch-target requirements.
- Use the existing LLM translation endpoint to discover additional Chinese
  Wikipedia candidates from article context.
- Keep exact-title and redirect validation through the MediaWiki API; LLM
  output alone must never create a Wiki link.
- Preserve the denylist, disambiguation rejection, one-link-per-page rule,
  code/title exclusions, and catalog matching as a fallback.
- Increase useful link coverage without turning articles into link farms.

## Implementation

- [x] Rework selection capture and toolbar positioning/animation.
- [x] Add LLM Wiki candidate extraction and response parser.
- [x] Merge LLM candidates with catalog candidates and Wikipedia search fallback.
- [x] Raise bounded per-article link capacity and retain density rules.
- [x] Surface LLM scan counts in Studio Wiki.
- [x] Add parser/integration tests, build, deploy and browser verification.

## Verification

- The annotation action is now a bottom reading-dock instead of a floating pill
  over the selected line. It disappears on scroll or selection collapse.
- Desktop `1440x950` and mobile `390x844` Playwright regression passed. The
  mobile dock keeps a 44px touch target and light-mode contrast remains
  `17.55:1`.
- Production LLM scan: 26 extracted candidates, 25 MediaWiki-resolved,
  21 selected, 0 errors, 27 total links across both articles.
- Generic catalog-only two-character terms are disabled when LLM is active.
  Numeric classifier phrases and generic terms such as `三层`, `方向`, `材料`,
  `参照`, `玻璃`, and `Canvas2` are rejected.
- LAX release: `/srv/sails-site/releases/20261202T171015Z`.
- Browser evidence:
  `C:\Users\Sails\.qa-playwright\sails-annotation-qa-20261203T010241`.
