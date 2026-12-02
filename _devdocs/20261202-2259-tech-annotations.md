# Tech Blog: Group Annotations and Comment Quotes

Request time: 2026-12-02 22:59 HKT

## Confirmed defects

- Direct GitHub login navigation cannot send `X-Sails-API-Version`; OAuth GET
  start/callback must be version-exempt.
- Public brand is `Sails's Tech.`, not `Sail's Tech.`

## Competitor findings (cubk.cn)

- Selecting article text reveals a floating `批注` action.
- Desktop opens a right-side drawer; mobile uses a bottom sheet.
- The drawer shows the selected passage, a copy action, existing annotations,
  authenticated user messages, and a GitHub login gate.
- The article exposes an annotation count and a list of all annotations.
- Annotation messages include the passage quote and a text-fragment source link.
- Comments support threaded replies separately from annotation threads.

## Implementation

- [x] Version-exempt OAuth browser navigation endpoints.
- [x] Normalize `Sails's Tech.` branding.
- [x] Add annotation thread/message tables and comment quote references.
- [x] Add public annotation read + authenticated write APIs.
- [x] Add inline annotation marks with participant/message counts.
- [x] Add selection toolbar and desktop drawer/mobile sheet.
- [x] Allow quoting an annotation into the article comment composer.
- [x] Add tests, build, deploy and desktop/mobile verification.

## Verification

- Server tests cover anonymous reads, authenticated writes, two-user thread
  merging, context isolation, comment quotes, channel isolation, and OAuth
  navigation without `X-Sails-API-Version`.
- Playwright verified the two-user thread, new selection, comment quote,
  all-annotations view, desktop drawer, 390px mobile sheet, and 17.55:1
  light-mode article contrast.
- Verification evidence:
  `C:\Users\Sails\.qa-playwright\sails-annotation-qa-20261202T233335`.
- LAX release: `/srv/sails-site/releases/20261202T153615Z`.
- Pre-deploy rollback backup:
  `/root/sails-site-deploy-backups/20261202T153615Z` (SQLite online backup and
  previous `server/`).
- Production checks: OAuth start without `X-Sails-API-Version` returns `302`
  to GitHub; comments/annotations use `no-store`; public title and description
  both use `Sails's Tech.`; `sails-site.service` is active.
