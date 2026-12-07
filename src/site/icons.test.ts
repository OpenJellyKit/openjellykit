import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as lucide from 'lucide-react';
import { describe, expect, it } from 'vitest';
import * as siteIcons from './icons';

/** Strips <svg ...> wrapper to compare only the inner drawing primitives. */
function innerSvg(markup: string): string {
  const match = /^<svg\b[^>]*>([\s\S]*)<\/svg>$/.exec(markup);
  if (!match) throw new Error(`Expected an <svg> element, got: ${markup}`);
  return match[1] ?? '';
}

const LUCIDE_ALIAS: Record<string, keyof typeof lucide> = {
  ImageIcon: 'Image',
};

/** Marks of other organisations. lucide-react carries none, so these have no twin to match. */
const BRAND_MARKS = new Set(['GitHubMark']);

describe('server-safe site icons', () => {
  it('render identical SVG geometry to lucide-react with aria-hidden="true"', () => {
    const entries = Object.entries(siteIcons).filter(([name]) => !BRAND_MARKS.has(name));
    expect(entries.length).toBeGreaterThan(25);

    for (const [name, SiteIcon] of entries) {
      const lucideName = LUCIDE_ALIAS[name] ?? (name as keyof typeof lucide);
      const LucideIcon = lucide[lucideName] as typeof SiteIcon;
      expect(LucideIcon, `lucide-react export for ${name}`).toBeDefined();

      const siteHtml = renderToStaticMarkup(createElement(SiteIcon));
      const lucideHtml = renderToStaticMarkup(createElement(LucideIcon, { 'aria-hidden': true }));

      expect(siteHtml, `${name} aria-hidden`).toContain('aria-hidden="true"');
      expect(siteHtml, `${name} viewBox`).toContain('viewBox="0 0 24 24"');
      expect(innerSvg(siteHtml), `${name} SVG geometry`).toBe(innerSvg(lucideHtml));
    }
  });

  it('draw a brand mark as one filled shape on the same grid, hidden from assistive technology', () => {
    for (const name of BRAND_MARKS) {
      const Mark = siteIcons[name as keyof typeof siteIcons];
      expect(Mark, name).toBeDefined();
      const html = renderToStaticMarkup(createElement(Mark, { className: 'size-4' }));

      expect(html, `${name} aria-hidden`).toContain('aria-hidden="true"');
      expect(html, `${name} viewBox`).toContain('viewBox="0 0 24 24"');
      expect(html, `${name} takes the text colour`).toContain('fill="currentColor"');
      expect(html, `${name} className`).toContain('class="size-4"');
      expect(html, `${name} has no outline`).not.toContain('stroke');
      expect(innerSvg(html), `${name} is a single path`).toMatch(/^<path d="[^"]+"><\/path>$/);
      // Nothing in it may point outside the page: the content security policy would refuse it.
      expect(html, `${name} is self-contained`).not.toMatch(/href=|url\(|<image|<use/);
    }
  });

  it('forwards className and strokeWidth overrides', () => {
    const html = renderToStaticMarkup(
      createElement(siteIcons.Search, { className: 'size-4', strokeWidth: 1.75 }),
    );
    expect(html).toContain('class="size-4"');
    expect(html).toContain('stroke-width="1.75"');
  });
});
