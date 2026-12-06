import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  analyse,
  htmlToText,
  inspect,
  MAX_TARGETS,
  parseTargets,
  shouldReadAsHtml,
  TOP_ROWS,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base = defaultValues(fields) as Options;
const opts = (patch: Partial<Options> = {}): Options => ({ ...base, ...patch });

describe('analyse: single words', () => {
  it('counts words against the total, case-insensitively', () => {
    const result = analyse('Cats chase mice. Cats sleep. CATS!', opts({ common: false }));
    expect(result.words).toBe(6);
    expect(result.distinct).toBe(4);
    expect(result.phrases[0]).toEqual({ phrase: 'cats', count: 3, density: 50 });
  });

  it('leaves out common words when asked, but still counts them in the total', () => {
    const result = analyse('the cat and the dog and the bird', opts());
    expect(result.words).toBe(8);
    expect(result.phrases.map((p) => p.phrase)).toEqual(['bird', 'cat', 'dog']);
    expect(result.phrases[0]?.density).toBeCloseTo(12.5);
    const all = analyse('the cat and the dog and the bird', opts({ common: false }));
    expect(all.phrases[0]).toEqual({ phrase: 'the', count: 3, density: 37.5 });
  });

  it('ignores numbers on their own but counts them as words', () => {
    const result = analyse('2024 2024 2024 plan', opts());
    expect(result.words).toBe(4);
    expect(result.phrases).toEqual([{ phrase: 'plan', count: 1, density: 25 }]);
  });

  it('handles accents, non-Latin scripts and emoji', () => {
    const result = analyse('Café café CAFÉ 🍰 Ελλάδα ελλάδα', opts());
    expect(result.phrases[0]).toEqual({ phrase: 'café', count: 3, density: 60 });
    expect(result.phrases[1]?.phrase).toBe('ελλάδα');
  });

  it('refuses text with no words', () => {
    expect(() => analyse('   ... !!! ', opts())).toThrow(s.noWords);
    expect(() => analyse('', opts())).toThrow(s.noWords);
  });

  it('keeps only the top rows', () => {
    const text = Array.from(
      { length: 80 },
      (_, i) => `word${String.fromCharCode(97 + (i % 26))}${i}`,
    ).join(' ');
    const result = analyse(text, opts());
    expect(result.phrases).toHaveLength(TOP_ROWS);
    expect(result.candidates).toBe(80);
  });
});

describe('analyse: phrases', () => {
  const text =
    'Solar panels save money. Solar panels need sun. Buy solar panels, and battery storage. Battery storage helps.';

  it('finds repeated two-word phrases that do not cross punctuation', () => {
    const result = analyse(text, opts({ size: 'two' }));
    expect(result.phrases.slice(0, 2)).toEqual([
      { phrase: 'solar panels', count: 3, density: (3 / 17) * 100 },
      { phrase: 'battery storage', count: 2, density: (2 / 17) * 100 },
    ]);
    expect(result.phrases.some((p) => p.phrase === 'panels and')).toBe(false);
    expect(result.phrases.some((p) => p.phrase === 'panels battery')).toBe(false);
  });

  it('drops phrases that start or end with a common word, unless asked not to', () => {
    const t = 'price of gold. price of gold. of the. of the.';
    expect(analyse(t, opts({ size: 'three' })).phrases.map((p) => p.phrase)).toEqual([
      'price of gold',
    ]);
    expect(analyse(t, opts({ size: 'two' })).phrases).toEqual([]);
    expect(analyse(t, opts({ size: 'two', common: false })).phrases.map((p) => p.phrase)).toEqual([
      'of gold',
      'of the',
      'price of',
    ]);
  });

  it('needs a phrase to repeat to list it', () => {
    expect(analyse('one two three four', opts({ size: 'two', common: false })).phrases).toEqual([]);
  });

  it('treats a blank line as a break', () => {
    const result = analyse('red apple\n\nred apple\n\napple red', opts({ size: 'two' }));
    expect(result.phrases).toEqual([{ phrase: 'red apple', count: 2, density: (2 / 6) * 100 }]);
  });
});

describe('targets', () => {
  it('parses comma-separated keywords, and limits how many', () => {
    expect(parseTargets(' Solar Panels , battery,, ')).toEqual([['solar', 'panels'], ['battery']]);
    expect(parseTargets('')).toEqual([]);
    const many = Array.from({ length: MAX_TARGETS + 1 }, (_, i) => `k${i}`).join(',');
    expect(() => parseTargets(many)).toThrow(s.tooManyTargets(MAX_TARGETS));
  });

  it('counts each keyword in full, never across punctuation', () => {
    const result = analyse(
      'Solar panels. Solar, panels. solar panels',
      opts({ targets: 'solar panels, wind' }),
    );
    expect(result.targets).toEqual([
      { phrase: 'solar panels', count: 2, density: (2 / 6) * 100 },
      { phrase: 'wind', count: 0, density: 0 },
    ]);
  });
});

describe('htmlToText', () => {
  it('keeps visible words and drops markup, scripts, styles and comments', () => {
    const html =
      '<!doctype html><html><head><title>T</title><style>p{color:red}</style></head><body><p>Hello <b>world</b> &amp; friends&nbsp;&#8212;&#x41;</p><script>var hidden = 1;</script><!-- secret --></body></html>';
    expect(htmlToText(html).replace(/\s+/g, ' ').trim()).toBe('Hello world & friends —A');
  });

  it('leaves a lone less-than sign and unknown entities alone', () => {
    expect(htmlToText('a < b &bogus; c')).toBe('a < b &bogus; c');
    expect(htmlToText('text <b unclosed')).toContain('unclosed');
  });

  it('copes with an unclosed script or comment', () => {
    expect(htmlToText('before <script> never closed').trim()).toBe('before');
    expect(htmlToText('before <!-- never closed').trim()).toBe('before');
  });

  it('keeps the body when the optional </head> is left out, or an SVG closes itself', () => {
    const noHeadEnd =
      '<html><head><title>Hidden</title><style>p{}</style><body><p>Solar panels work</p>';
    expect(htmlToText(noHeadEnd).replace(/\s+/g, ' ').trim()).toBe('Solar panels work');
    const selfClosing = '<p>A <svg viewBox="0 0 1 1"/> solar panel</p>';
    expect(htmlToText(selfClosing).replace(/\s+/g, ' ').trim()).toBe('A solar panel');
  });

  it('stays fast on hostile markup', () => {
    const started = Date.now();
    htmlToText('<script>'.repeat(50_000) + '<a'.repeat(50_000));
    htmlToText('<!--'.repeat(100_000));
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('detects HTML by file name or content, unless told', () => {
    expect(shouldReadAsHtml('plain', 'auto', 'page.HTML')).toBe(true);
    expect(shouldReadAsHtml('<p>hi</p>', 'auto')).toBe(true);
    expect(shouldReadAsHtml('a < b > c', 'auto')).toBe(false);
    expect(shouldReadAsHtml('<p>hi</p>', 'text')).toBe(false);
    expect(shouldReadAsHtml('plain', 'html')).toBe(true);
  });
});

describe('inspect', () => {
  it('builds a readout for the sample', () => {
    const readout = inspect(s.sample, opts({ targets: 'solar panels, battery storage' }));
    expect(readout.summary?.text).toMatch(/words/);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('panels');
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows[0]?.[0]).toBe('solar panels');
  });

  it('warns about a keyword above 3%', () => {
    const readout = inspect('buy shoes buy shoes now', opts({ targets: 'shoes' }));
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.highDensity('shoes', '40.00'),
    });
  });

  it('reads HTML pasted as text', () => {
    const readout = inspect('<p>alpha <em>beta</em></p><style>.x{}</style>', opts());
    expect(readout.summary?.text).toBe(s.summary(2, 2));
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.readAsHtml });
  });

  it('handles a large text quickly', () => {
    const text = `${s.sample}\n\n`.repeat(2000);
    const started = Date.now();
    const readout = inspect(text, opts({ size: 'three' }));
    expect(readout.summary?.text).toMatch(/words/);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
