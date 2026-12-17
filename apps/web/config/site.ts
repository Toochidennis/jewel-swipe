import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { HtmlTagDescriptor, Plugin } from 'vite';

/** One source for the names and colours used by the page head, manifest and share card. */
export const SITE = {
  name: 'Prismline — Jewel Slide Puzzle',
  shortName: 'Prismline',
  description:
    'Slide glass jewels, drop them with gravity and clear full rows. A free jewel block puzzle you can play in your browser, online or offline.',
  themeColor: '#230c55',
} as const;

/** The deployed address from SITE_URL, e.g. https://prismline.example or https://user.github.io/repo. */
export function siteUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value || !/^https?:\/\/[^/\s]+/i.test(value)) return null;
  return value.replace(/\/+$/, '');
}

/** Tags that need an absolute URL, so they are only written when the site URL is known. */
export function seoTags(url: string | null): HtmlTagDescriptor[] {
  if (!url) return [];
  const page = `${url}/`;
  const image = `${url}/og-image.jpg`;
  return [
    { tag: 'link', attrs: { rel: 'canonical', href: page } },
    { tag: 'meta', attrs: { property: 'og:url', content: page } },
    { tag: 'meta', attrs: { property: 'og:image', content: image } },
    { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
  ].map((tag) => ({ ...tag, injectTo: 'head' as const }));
}

export function robotsTxt(url: string | null): string {
  return `User-agent: *\nAllow: /\n${url ? `\nSitemap: ${url}/sitemap.xml\n` : ''}`;
}

export function sitemapXml(url: string, lastmod: string): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${url}/</loc><lastmod>${lastmod}</lastmod></url>`,
    '</urlset>',
    '',
  ].join('\n');
}

/**
 * The offline worker. Every build file is precached under a cache named by the build's
 * content hash. Pages are network-first (a new release shows up on the next visit) and
 * fall back to the cached game offline; hashed assets are cache-first.
 */
export function serviceWorker(version: string, files: readonly string[]): string {
  return `const CACHE = ${JSON.stringify(`${SITE.shortName.toLowerCase()}-${version}`)};
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./', copy));
          }
          return response;
        })
        .catch(() => caches.match('./', { ignoreVary: true }).then((cached) => cached || Response.error())),
    );
    return;
  }
  event.respondWith(
    // ignoreVary: hosts often send "Vary: Origin", which would stop module scripts matching.
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
`;
}

/** Writes the SEO tags, robots.txt, sitemap.xml and sw.js into a production build. */
export function sitePlugin(rawUrl: string | undefined): Plugin {
  const url = siteUrl(rawUrl);
  let publicDir = '';
  return {
    name: 'prismline-site',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
      if (!url)
        config.logger.warn(
          'SITE_URL is not set: canonical, og:url, absolute share images and sitemap.xml are skipped.',
        );
    },
    transformIndexHtml: () => seoTags(url),
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt(url) });
        if (url)
          this.emitFile({
            type: 'asset',
            fileName: 'sitemap.xml',
            source: sitemapXml(url, new Date().toISOString().slice(0, 10)),
          });
        const hash = createHash('sha256').update(serviceWorker('', []));
        const files = new Set<string>();
        for (const item of Object.values(bundle)) {
          if (item.fileName.endsWith('.map')) continue;
          hash.update(item.fileName).update(item.type === 'chunk' ? item.code : item.source);
          files.add(item.fileName === 'index.html' ? '' : item.fileName);
        }
        for (const file of readdirSync(publicDir, { recursive: true, encoding: 'utf8' })) {
          const path = join(publicDir, file);
          if (!statSync(path).isFile()) continue;
          const name = relative(publicDir, path).replaceAll('\\', '/');
          hash.update(name).update(readFileSync(path));
          // Share cards and store screenshots are for crawlers and installers, not offline play.
          if (!/^(screenshots\/|og-image)/.test(name)) files.add(name);
        }
        const version = hash.digest('hex').slice(0, 12);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: serviceWorker(
            version,
            [...files].sort().map((file) => `./${file}`),
          ),
        });
      },
    },
  };
}
