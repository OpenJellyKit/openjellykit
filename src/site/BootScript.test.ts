import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { storageKey } from '@/lib/storage';
import { bootScriptSource } from './BootScript';
import { THEME_COLORS } from './theme-color';

type Meta = { name: string; content: string; attrs: Record<string, string> };

/** Runs the real boot script against a minimal stand-in for the page. */
function boot(
  storage: Record<string, string>,
  systemDark = false,
  navigator: unknown = { clipboard: { read: () => undefined } },
) {
  const dataset: Record<string, string> = {};
  const metas: Meta[] = [
    { name: 'theme-color', content: THEME_COLORS.light, attrs: { media: 'light' } },
    { name: 'theme-color', content: THEME_COLORS.dark, attrs: { media: 'dark' } },
  ];
  const head = {
    querySelector: (selector: string) =>
      selector === 'meta[name="theme-color"]'
        ? (metas.find((meta) => meta.name === 'theme-color') ?? null)
        : null,
    insertBefore(node: Meta, before: Meta | null) {
      const index = before ? metas.indexOf(before) : metas.length;
      metas.splice(index, 0, node);
    },
  };
  const context: Record<string, unknown> = {
    document: {
      documentElement: { dataset },
      head,
      createElement: (): Meta => {
        const meta: Meta = { name: '', content: '', attrs: {} };
        return Object.assign(meta, {
          setAttribute: (name: string, value: string) => (meta.attrs[name] = value),
        });
      },
    },
    localStorage: { getItem: (key: string) => storage[key] ?? null },
    matchMedia: () => ({ matches: systemDark }),
    navigator,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  context.window = context;
  runInNewContext(bootScriptSource, context);
  // The meta that a browser would use: the first one that applies.
  const applied = metas.find(
    (meta) => !meta.attrs.media || meta.attrs.media === (systemDark ? 'dark' : 'light'),
  );
  return { dataset, metas, themeColor: applied?.content };
}

const SETTINGS = storageKey('settings');
const FAVORITES = storageKey('favorites');
const RECENTS = storageKey('recents');

describe('boot script', () => {
  it('follows the system theme when nothing is chosen, and leaves the bar colours alone', () => {
    expect(boot({}).dataset.theme).toBe('light');
    const dark = boot({}, true);
    expect(dark.dataset.theme).toBe('dark');
    expect(dark.metas).toHaveLength(2);
    expect(dark.themeColor).toBe(THEME_COLORS.dark);
  });

  it('applies a chosen theme to the page and to the browser bar', () => {
    const dark = boot({ [SETTINGS]: JSON.stringify({ theme: 'dark' }) });
    expect(dark.dataset.theme).toBe('dark');
    expect(dark.themeColor).toBe(THEME_COLORS.dark);

    const light = boot({ [SETTINGS]: JSON.stringify({ theme: 'light' }) }, true);
    expect(light.dataset.theme).toBe('light');
    expect(light.themeColor).toBe(THEME_COLORS.light);
  });

  it('keeps a chosen dark theme whatever is wrong with the stored pins', () => {
    const settings = JSON.stringify({ theme: 'dark' });
    for (const [favorites, recents] of [
      ['[null]', '[]'],
      ['[{"id":"a/b","title":"A"}]', '[null]'],
      ['{"id":"a/b"}', '7'],
      ['[1, "x", [], {"id": 4}]', '[{"title":"no id"}]'],
      ['not json', '[]'],
    ] as const) {
      const result = boot({ [SETTINGS]: settings, [FAVORITES]: favorites, [RECENTS]: recents });
      expect(result.dataset.theme, `${favorites} ${recents}`).toBe('dark');
      expect(result.themeColor).toBe(THEME_COLORS.dark);
    }
  });

  it('reserves rows only for pins the home page will show', () => {
    const pin = (id: string) => ({ id, title: id });
    expect(boot({ [FAVORITES]: '[null]' }).dataset.pins).toBeUndefined();
    expect(boot({ [FAVORITES]: JSON.stringify([pin('pdf/merge-pdf')]) }).dataset.pins).toBe('1');
    expect(
      boot({
        [FAVORITES]: JSON.stringify([pin('pdf/merge-pdf')]),
        [RECENTS]: JSON.stringify([null, pin('pdf/merge-pdf'), pin('code/base64')]),
      }).dataset.pins,
    ).toBe('2');
    // A recent tool that is also a favorite shows only once, in favorites.
    expect(
      boot({
        [FAVORITES]: JSON.stringify([pin('pdf/merge-pdf')]),
        [RECENTS]: JSON.stringify([pin('pdf/merge-pdf'), pin('Not An Id')]),
      }).dataset.pins,
    ).toBe('1');
  });

  it('marks a browser that cannot read the clipboard, so no Paste button is drawn for it', () => {
    expect('nopaste' in boot({}).dataset).toBe(false);
    // Firefox: a clipboard that can be written to but not read.
    expect(boot({}, false, { clipboard: {} }).dataset.nopaste).toBe('');
    // A page not served securely has no clipboard at all. The theme is still set.
    const insecure = boot({}, true, {});
    expect(insecure.dataset.nopaste).toBe('');
    expect(insecure.dataset.theme).toBe('dark');
  });
});
