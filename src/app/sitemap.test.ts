import { describe, expect, it } from 'vitest';
import { absoluteUrl } from '@/site.config';
import { allTools } from '@/site/registry';
import sitemap from './sitemap';

const entries = sitemap();
const paths = entries.map((entry) => new URL(entry.url).pathname);

describe('sitemap.xml', () => {
  it('lists the home page, all-tools directory, every tool, and the site pages', () => {
    expect(paths).toContain('/');
    expect(paths).toContain('/tools/');
    expect(paths).toContain('/about/');
    expect(paths).toContain('/privacy/');
    expect(paths).toContain('/terms/');
    expect(paths).toContain('/contact/');
    expect(paths).toContain('/methodology/');
    expect(paths).toContain('/verify/');
    expect(paths).toContain('/licenses/');
    for (const tool of allTools) expect(paths).toContain(`/${tool.category}/${tool.slug}/`);
  });

  it('leaves out the per-device pages, which are noindex', () => {
    for (const path of ['/favorites/', '/recent/', '/settings/', '/offline/']) {
      expect(paths, path).not.toContain(path);
    }
  });

  it('gives every entry an absolute address and a last-modified date', () => {
    for (const entry of entries) {
      expect(entry.url.startsWith(absoluteUrl('/')), entry.url).toBe(true);
      expect(entry.lastModified, entry.url).toBeInstanceOf(Date);
    }
  });

  it('dates each page by its own last change, never the time of the build', () => {
    const times = entries.map((entry) => (entry.lastModified as Date).getTime());
    for (const time of times) expect(Number.isNaN(time)).toBe(false);
    expect(new Set(times).size).toBeGreaterThan(1);
    // Generated from git history, so no date can be later than now or built from the clock.
    expect(Math.max(...times)).toBeLessThanOrEqual(Date.now());
    // The same input gives the same dates: a second call changes nothing.
    expect(sitemap().map((entry) => entry.lastModified)).toEqual(
      entries.map((entry) => entry.lastModified),
    );
  });

  it('lists nothing twice', () => {
    expect(new Set(paths).size).toBe(paths.length);
  });
});
