# Prismline — Jewel Slide Puzzle

Slide glass jewels left and right, let gravity drop them, and clear full rows before the
stack reaches the top. Prismline runs in any modern browser, installs as an app (PWA) and
plays offline.

![Prismline share card](apps/web/public/og-image.jpg)

## Stack

- **Phaser 4** + **TypeScript** (strict), built with **Vite**
- npm workspaces:
  - `packages/game-engine`: the rules. Pure, deterministic TypeScript with no browser APIs.
  - `packages/game-contracts`: shared types, commands and events.
  - `apps/web`: the Phaser game, HTML interface, audio and PWA.
- **Vitest** unit tests (100% coverage on the engine), **Playwright** browser tests

## Develop

Requires Node.js 22.13 or later (24+ to regenerate the art).

```bash
npm ci
npm run dev            # http://localhost:5173
npm test               # unit tests
npm run test:coverage
npx playwright install chromium   # once
npm run test:e2e       # browser tests
npm run lint && npm run typecheck && npm run format:check
```

## Build and deploy

```bash
SITE_URL=https://your-domain.example npm run build   # output: apps/web/dist
npm run preview                                       # serve the build locally
```

`apps/web/dist` is a static site: upload it to any static host (Netlify, Vercel,
Cloudflare Pages, GitHub Pages, S3…). No server or database is needed.

| Variable | Purpose |
|---|---|
| `SITE_URL` | Public address, no trailing slash. Adds the canonical link, `og:url`, absolute share-image URLs and `sitemap.xml`. |
| `BASE_PATH` | Only for a sub-folder deploy, e.g. `/jewel-swipe/` on GitHub Pages. Defaults to `/`. |

Host settings that matter:

- Serve over HTTPS (required for the service worker and the install prompt).
- Serve `sw.js` and `index.html` with `Cache-Control: no-cache` so updates reach players.
- Files under `assets/` have content hashes and can be cached for a year (`immutable`).

## What the build includes

- **SEO**: title and description, Open Graph and Twitter cards with a 1200×630 share image,
  schema.org `VideoGame` data, `robots.txt`, and with `SITE_URL` a canonical URL and `sitemap.xml`.
- **PWA**: web app manifest, 192/512 and maskable icons, Apple touch icon, store screenshots,
  and a service worker that precaches the whole game, so it loads instantly and plays offline.
  New releases are picked up on the next visit.

Regenerate the icons, share image and screenshots after changing the jewel art (with the dev
server running, since the screenshots come from the live game):

```bash
npm run art -- http://localhost:5173/
```

## License

Code: MIT (see `LICENSE`). Manrope font: SIL Open Font License (`apps/web/public/licenses`).
