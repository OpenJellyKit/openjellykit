import { afterEach, describe, expect, it, vi } from 'vitest';

/** The site config reads its environment once, at import, so each case loads it fresh. */
async function loadRobots(env: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const { default: robots } = await import('./robots');
  return robots();
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('robots.txt', () => {
  it('disallows everything while indexing is off', async () => {
    const result = await loadRobots({ NEXT_PUBLIC_ALLOW_INDEXING: 'false' });
    expect(result.rules).toEqual([{ userAgent: '*', disallow: '/' }]);
    expect(result.sitemap).toBeUndefined();
  });

  it('treats anything other than the literal "true" as off', async () => {
    const result = await loadRobots({ NEXT_PUBLIC_ALLOW_INDEXING: 'yes' });
    expect(result.rules).toEqual([{ userAgent: '*', disallow: '/' }]);
  });

  it('blocks nothing once indexing is on, so crawlers can read a page’s own noindex', async () => {
    const result = await loadRobots({
      NEXT_PUBLIC_ALLOW_INDEXING: 'true',
      NEXT_PUBLIC_SITE_URL: 'https://www.example.org/',
    });
    expect(result.rules).toEqual([{ userAgent: '*', allow: '/' }]);
    expect(result.sitemap).toBe('https://www.example.org/sitemap.xml');
    expect(result.host).toBeUndefined();
  });
});
