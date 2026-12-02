# Tech Wiki Denylist & Internal Entries

Request time: 2026-12-02 15:01 HKT

## Decisions

- Wiki auto-linking is enabled only on `sails.oxygenai.top`.
- Recognition changes from a curated engineering allowlist to broad Chinese
  Wikipedia title matching filtered by a denylist.
- A matched term opens an internal `/wiki/:title` page.
- Internal entries cache a short Chinese Wikipedia extract and show CC BY-SA
  attribution plus the original source link.
- GitHub comments remain tech-only and become visible immediately.
- Email/QQ notifications remain out of scope.
- Light-mode article contrast and the 30-minute EN/KO translation worker must
  remain green.

## ToDo

- [x] Add broad Wiki title scanning with a cached title dump and OpenCC matching.
- [x] Persist per-post selected Wiki terms and denylist filtering.
- [x] Add cached internal Wiki entry API and `/wiki/:title` page.
- [x] Change Markdown links to open internal entries.
- [x] Change comments to direct-visible on tech articles.
- [x] Update Studio Wiki UI for automatic terms + denylist.
- [x] Run type/lint/server/build tests.
- [x] Deploy to LAX and verify desktop/mobile, light/dark, i18n, comments, Wiki.
- [x] Publish source and wait for GitHub Actions.

## Verification

- `npm run check`, `npm run lint`, `npm run test:server` and `npm run build`
  pass.
- Server tests now cover direct-visible comments, Wiki channel isolation,
  internal entry cache, image-proxy API-version exemption, broad catalog
  matching, OpenCC redirects and denylist filtering.
- LAX title scan: 2 articles, 490 candidates, 195 resolved, 16 final links.
  Current matches include `iOS 7`, `超椭圆`, `Safari`, `设计学`, `ChatGPT`,
  `GitHub`, `提示词工程` and `搜索引擎`.
- Playwright at `1440×950` and `390×844`: light article contrast `17.55:1`,
  inline code `16.47:1`, dark article navigation `17.83:1`, horizontal
  overflow `0`, proxied Wiki thumbnail loads, and EN/KO article switching
  remains functional.
- Source commit `d9f5737d49440cb8f85979a427bd8c8048cac99b` passed GitHub
  Actions `Check SailsSite` run `46836799813`.
