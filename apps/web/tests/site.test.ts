import { describe, expect, it, vi } from 'vitest';
import { SITE, robotsTxt, seoTags, serviceWorker, siteUrl, sitemapXml } from '../config/site';
import { registerServiceWorker } from '../src/pwa';

describe('site URL', () => {
  it('accepts http(s) origins and paths, without a trailing slash', () => {
    expect(siteUrl('https://prismline.example/')).toBe('https://prismline.example');
    expect(siteUrl(' https://user.github.io/jewel-swipe/ ')).toBe(
      'https://user.github.io/jewel-swipe',
    );
  });
  it('is absent when unset or not an http(s) URL', () => {
    expect(siteUrl(undefined)).toBeNull();
    expect(siteUrl('')).toBeNull();
    expect(siteUrl('prismline.example')).toBeNull();
    expect(siteUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('SEO tags', () => {
  it('adds canonical, og:url and absolute share images when the site URL is known', () => {
    const tags = seoTags('https://prismline.example');
    const attrs = tags.map((tag) => tag.attrs);
    expect(attrs).toContainEqual({ rel: 'canonical', href: 'https://prismline.example/' });
    expect(attrs).toContainEqual({ property: 'og:url', content: 'https://prismline.example/' });
    expect(attrs).toContainEqual({
      property: 'og:image',
      content: 'https://prismline.example/og-image.jpg',
    });
    expect(attrs).toContainEqual({
      name: 'twitter:image',
      content: 'https://prismline.example/og-image.jpg',
    });
    expect(tags.every((tag) => tag.injectTo === 'head')).toBe(true);
  });
  it('adds nothing without a site URL (the static tags in index.html still apply)', () => {
    expect(seoTags(null)).toEqual([]);
  });
});

describe('robots and sitemap', () => {
  it('allows crawling and points at the sitemap when the site URL is known', () => {
    expect(robotsTxt('https://prismline.example')).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://prismline.example/sitemap.xml\n',
    );
    expect(robotsTxt(null)).toBe('User-agent: *\nAllow: /\n');
  });
  it('lists the game page', () => {
    const xml = sitemapXml('https://prismline.example', '2026-12-09');
    expect(xml).toContain('<loc>https://prismline.example/</loc>');
    expect(xml).toContain('<lastmod>2026-12-09</lastmod>');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });
});

describe('service worker source', () => {
  it('precaches every listed file under a versioned cache', () => {
    const source = serviceWorker('abc123', ['./', './assets/game-1.js', './icons/icon-192.png']);
    expect(source).toContain(`const CACHE = "${SITE.shortName.toLowerCase()}-abc123"`);
    expect(source).toContain('"./assets/game-1.js"');
    expect(source).toContain('"./icons/icon-192.png"');
    expect(source).toContain('skipWaiting');
    expect(source).toContain('clients.claim');
    expect(source).toContain('ignoreVary: true');
    // It must be valid JavaScript.
    expect(() => new Function(source)).not.toThrow();
  });
});

describe('service worker registration', () => {
  it('registers sw.js under the base path once the page has loaded', async () => {
    const register = vi.fn(() => Promise.resolve());
    const listeners: (() => void)[] = [];
    registerServiceWorker(
      { serviceWorker: { register } },
      { addEventListener: (_type: string, listener: () => void) => listeners.push(listener) },
      '/jewel-swipe/',
    );
    expect(register).not.toHaveBeenCalled();
    listeners.forEach((listener) => listener());
    expect(register).toHaveBeenCalledWith('/jewel-swipe/sw.js');
  });
  it('ignores browsers without service workers and registration failures', async () => {
    const target = { addEventListener: vi.fn() };
    registerServiceWorker({}, target, '/');
    expect(target.addEventListener).not.toHaveBeenCalled();
    const register = vi.fn(() => Promise.reject(new Error('blocked')));
    let load = () => {};
    registerServiceWorker(
      { serviceWorker: { register } },
      { addEventListener: (_type: string, listener: () => void) => (load = listener) },
      '/',
    );
    expect(() => load()).not.toThrow();
    await Promise.resolve();
  });
});
