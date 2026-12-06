import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatBlocks, generateBlocks, generateLorem, measure, type Random } from './logic';
import { s } from './strings';

/** A small deterministic generator (mulberry32), so every run sees the same text. */
function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const base = { unit: 'paragraphs', count: 3, classic: true, format: 'plain' } as const;
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

describe('generateLorem', () => {
  it('makes the asked number of paragraphs, the first starting with the classic sentence', () => {
    const text = generateLorem(base, seeded(1));
    const paragraphs = text.split('\n\n');
    expect(paragraphs).toHaveLength(3);
    expect(
      paragraphs[0]?.startsWith('Lorem ipsum dolor sit amet, consectetur adipiscing elit. '),
    ).toBe(true);
    expect(paragraphs[1]?.startsWith('Lorem ipsum')).toBe(false);
    for (const paragraph of paragraphs) {
      expect(paragraph).toMatch(/^[A-Z][A-Za-z ,.]+\.$/);
      const sentences = paragraph.split('. ').length;
      expect(sentences).toBeGreaterThanOrEqual(4);
      expect(sentences).toBeLessThanOrEqual(7);
    }
  });

  it('can start without the classic opening', () => {
    expect(
      generateLorem({ ...base, classic: false }, seeded(2)).startsWith('Lorem ipsum dolor'),
    ).toBe(false);
  });

  it('makes exactly the asked number of words', () => {
    for (const count of [1, 2, 19, 20, 5000]) {
      const text = generateLorem({ ...base, unit: 'words', count }, seeded(count));
      expect(wordCount(text)).toBe(count);
      expect(text.endsWith('.')).toBe(true);
    }
    expect(generateLorem({ ...base, unit: 'words', count: 5 }, seeded(3))).toBe(
      'Lorem ipsum dolor sit amet.',
    );
    expect(generateLorem({ ...base, unit: 'words', count: 1 }, seeded(3))).toBe('Lorem.');
  });

  it('makes the asked number of sentences in one paragraph', () => {
    const text = generateLorem({ ...base, unit: 'sentences', count: 4 }, seeded(4));
    expect(text.startsWith('Lorem ipsum dolor sit amet, consectetur adipiscing elit. ')).toBe(true);
    expect(text.match(/\./g)).toHaveLength(4);
    expect(text).not.toContain('\n');
  });

  it('makes list items as plain lines, Markdown bullets or an HTML list', () => {
    const plain = generateLorem({ ...base, unit: 'list', count: 3 }, seeded(5)).split('\n');
    expect(plain).toHaveLength(3);
    expect(plain[0]).toBe('Lorem ipsum dolor sit amet');
    const markdown = generateLorem(
      { ...base, unit: 'list', count: 3, format: 'markdown' },
      seeded(5),
    );
    expect(markdown.split('\n').every((line) => line.startsWith('- '))).toBe(true);
    const html = generateLorem({ ...base, unit: 'list', count: 2, format: 'html' }, seeded(5));
    expect(html).toMatch(
      /^<ul>\n {2}<li>Lorem ipsum dolor sit amet<\/li>\n {2}<li>[A-Z][a-z ]+<\/li>\n<\/ul>$/,
    );
  });

  it('wraps paragraphs in <p> for HTML and leaves Markdown paragraphs plain', () => {
    const html = generateLorem({ ...base, count: 2, format: 'html' }, seeded(6)).split('\n');
    expect(html).toHaveLength(2);
    expect(html.every((line) => /^<p>[^<>]+<\/p>$/.test(line))).toBe(true);
    expect(generateLorem({ ...base, format: 'markdown' }, seeded(6))).toBe(
      generateLorem(base, seeded(6)),
    );
  });

  it('never repeats a word twice in a row', () => {
    const text = generateLorem({ ...base, unit: 'words', count: 3000, classic: false }, seeded(7));
    const list = text.toLowerCase().replace(/[.,]/g, '').split(' ');
    expect(list.some((word, i) => i > 0 && word === list[i - 1])).toBe(false);
  });

  it('is the same for the same random sequence', () => {
    expect(generateLorem(base, seeded(9))).toBe(generateLorem(base, seeded(9)));
  });

  it('refuses counts out of range', () => {
    expect(() => generateBlocks({ ...base, count: 0 })).toThrow(s.tooFew);
    expect(() => generateBlocks({ ...base, count: Number.NaN })).toThrow(ToolError);
    expect(() => generateBlocks({ ...base, count: 101 })).toThrow(s.tooMany(100));
    expect(() => generateBlocks({ ...base, unit: 'words', count: 5001 })).toThrow(s.tooMany(5000));
    expect(generateBlocks({ ...base, count: 100 })).toHaveLength(100);
  });

  it('rounds a fractional count down', () => {
    expect(wordCount(generateLorem({ ...base, unit: 'words', count: 7.9 }, seeded(10)))).toBe(7);
  });
});

describe('measure and formatBlocks', () => {
  it('counts words and characters of the text, not the markup', () => {
    const blocks = [
      { kind: 'paragraph', text: 'Lorem ipsum.' },
      { kind: 'paragraph', text: 'Dolor sit amet.' },
    ] as const;
    expect(measure(blocks)).toEqual({ words: 5, characters: 27 });
    expect(formatBlocks(blocks, 'html')).toBe('<p>Lorem ipsum.</p>\n<p>Dolor sit amet.</p>');
    expect(measure([])).toEqual({ words: 0, characters: 0 });
  });
});
