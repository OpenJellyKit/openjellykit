import { describe, expect, it } from 'vitest';
import { categoryHues } from '@/content/categories';
import { FILE_KINDS, kindsForExtension, kindsForToken, matchesToken } from '@/lib/file-kinds';
import { familyHue, kindTabs } from './kind-tabs';
import { allTools } from './registry';
import { FILE_FORMATS, PASTE_FORMATS, s } from '@/strings/site/file-entry';

describe('the index tabs of the drop target', () => {
  it('gives a family a tab only when a tool names a kind in it', () => {
    expect(kindTabs([])).toEqual([]);
    expect(kindTabs([['application/pdf']]).map((tab) => tab.family)).toEqual(['pdf']);
    expect(kindTabs([['image/*'], ['audio/mpeg']]).map((tab) => tab.family)).toEqual([
      'image',
      'audio',
    ]);
  });

  it('does not count "any file at all" as a claim to handle a kind', () => {
    expect(kindTabs([['*']])).toEqual([]);
    expect(kindTabs([['*'], ['application/zip']]).map((tab) => tab.family)).toEqual(['archive']);
  });

  it('keeps the order people meet files in, whatever order the tools come in', () => {
    const tabs = kindTabs([['video/mp4'], ['text/csv'], ['image/png'], ['application/pdf']]);
    expect(tabs.map((tab) => tab.family)).toEqual(['pdf', 'image', 'video', 'data']);
  });

  it('never shows a tab for files nobody can name', () => {
    const everything = kindTabs([FILE_KINDS.map((kind) => kind.id)]);
    expect(everything.map((tab) => tab.family)).not.toContain('binary');
  });

  it('colors a family as its category is colored, on the tab and on the file', () => {
    expect(familyHue('pdf')).toBe(categoryHues.pdf);
    expect(familyHue('video')).toBe(categoryHues.media);
    expect(familyHue('binary')).toBe(categoryHues.files);
    for (const tab of kindTabs([['application/pdf'], ['image/png']])) {
      expect(tab.hue).toBe(familyHue(tab.family));
    }
  });
});

describe('the tabs the site shows', () => {
  const tabs = kindTabs(allTools.map((tool) => tool.accepts?.kinds ?? []));

  it('lead with the files people bring most', () => {
    expect(tabs.slice(0, 4).map((tab) => tab.family)).toEqual(['pdf', 'image', 'video', 'audio']);
  });

  it('each stand for a family some tool on the site really takes', () => {
    for (const tab of tabs) {
      const takers = allTools.filter((tool) =>
        (tool.accepts?.kinds ?? []).some(
          (token) =>
            token !== '*' && kindsForToken(token).some((kind) => kind.family === tab.family),
        ),
      );
      expect(takers.length, `tools that take ${tab.family}`).toBeGreaterThan(0);
    }
  });

  it('each have a name', () => {
    for (const tab of tabs) expect(s.kindTab(tab.family), tab.family).not.toBe('');
  });
});

describe('the formats the drop target lists', () => {
  it('names only files that some tool declares it takes', () => {
    const tokens = allTools.flatMap((tool) => tool.accepts?.kinds ?? []);
    for (const format of FILE_FORMATS) {
      const kinds = kindsForExtension(format.toLowerCase());
      expect(kinds, format).not.toEqual([]);
      const taken = kinds.some((kind) =>
        tokens.some((token) => token !== '*' && matchesToken(token, kind)),
      );
      expect(taken, format).toBe(true);
    }
  });

  it('names only pasted text that some tool declares it recognises', () => {
    const signals = new Set(allTools.flatMap((tool) => tool.accepts?.text ?? []));
    for (const format of PASTE_FORMATS) {
      expect(signals.has(format.toLowerCase() as never), format).toBe(true);
    }
  });
});
