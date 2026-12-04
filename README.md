# SailsSite

Dynamic personal website and writing studio for [sails.oxygenai.top](https://sails.oxygenai.top).

The private writing room is deployed at
[sails-gg.oxygenai.top](https://sails-gg.oxygenai.top). Credentials are not
stored in this repository.

## Features

- Markdown articles with drafts, publishing, revisions, duplicate and
  conflict-safe saves
- Local KaTeX rendering for inline and display formulas, including fenced-code
  exclusion and fixed-position copy controls
- Multi-reader passage annotations with shared threads, participant counts,
  inline highlights, and annotation quotes in article comments
- Article collections with editable descriptions and visitor ordering
- Tag filtering and tag detail pages
- Music albums, artist profiles, track order, per-track covers and genres
- Timestamped LRC lyrics with optional bilingual Chinese translations
- Same-origin audio streaming with HTTP Range playback
- Site copy editing with server-injected first-paint text
- Image, audio and video uploads with paste-ready URLs
- Live X timeline and GitHub profile, repository, event and contribution
  heatmap views
- LLM-assisted Chinese Wikipedia discovery with MediaWiki validation,
  denylist filtering, and cached per-article auto-links
- Desktop-quality and mobile-budgeted React Three Fiber scenes
- Separate public/admin hostnames, CSRF-protected sessions and versioned APIs

## Stack

- React, Vite, React Three Fiber
- Node.js HTTP API
- SQLite via `node:sqlite`
- Nginx and systemd on LAX

## Development

```bash
npm ci
npm run check
npm run lint
npm run test:server
npm run build
```

The public API requires `X-Sails-API-Version: 1`. Admin routes are served only
on the admin hostname.

## Verification

GitHub Actions runs type checking, ESLint, server API tests and a production
build on every push to `main`.

Deployment notes are in [`deploy/lax/README.zh.md`](deploy/lax/README.zh.md).
