import { describe, expect, it } from 'vitest';
import {
  MAX_SEGMENT,
  fallbackSegmenter,
  orderVoices,
  pickVoice,
  platformSegmenter,
  splitSentences,
  type Segment,
  type VoiceInfo,
} from './logic';

const texts = (segments: Segment[]) => segments.map((segment) => segment.text);

/** Every segment's positions point at exactly its text in the original. */
const expectPositions = (text: string, segments: Segment[]) => {
  for (const segment of segments) {
    expect(text.slice(segment.start, segment.end)).toBe(segment.text);
  }
};

describe('splitSentences', () => {
  const both = [
    ['platform', platformSegmenter('en')],
    ['fallback', fallbackSegmenter],
  ] as const;

  for (const [name, segmenter] of both) {
    describe(`with the ${name} splitter`, () => {
      it('splits plain sentences and keeps their positions', () => {
        const text = 'The ferry leaves at seven. Is it late?  It is not!\n\nTickets cost more.';
        const segments = splitSentences(text, segmenter);
        expect(texts(segments)).toEqual([
          'The ferry leaves at seven.',
          'Is it late?',
          'It is not!',
          'Tickets cost more.',
        ]);
        expectPositions(text, segments);
      });

      it('returns nothing for empty, blank or punctuation-only text', () => {
        expect(splitSentences('', segmenter)).toEqual([]);
        expect(splitSentences('   \n\t ', segmenter)).toEqual([]);
        expect(splitSentences('... !!! ?', segmenter)).toEqual([]);
      });

      it('keeps a closing quote with its sentence', () => {
        expect(texts(splitSentences('She said “go.” Then she left.', segmenter))).toEqual([
          'She said “go.”',
          'Then she left.',
        ]);
      });

      it('handles accents, emoji and non-Latin scripts', () => {
        const text =
          'Ça va très bien. 🎉 Fête ce soir! Привет, мир. 今日は晴れです。明日は雨です。';
        const segments = splitSentences(text, segmenter);
        expect(texts(segments)).toEqual([
          'Ça va très bien.',
          '🎉 Fête ce soir!',
          'Привет, мир.',
          '今日は晴れです。',
          '明日は雨です。',
        ]);
        expectPositions(text, segments);
      });
    });
  }

  it('does not break inside a decimal number or a file name', () => {
    expect(
      texts(splitSentences('It costs 3.50 today. See notes.txt now.', fallbackSegmenter)),
    ).toEqual(['It costs 3.50 today.', 'See notes.txt now.']);
  });

  it('cuts a long sentence at a comma, then at a space, within the limit', () => {
    const clause = 'word '.repeat(30).trim();
    const text = `${clause}, ${clause}, ${clause}, ${clause}.`;
    const segments = splitSentences(text, fallbackSegmenter);
    expect(segments.length).toBeGreaterThan(1);
    for (const segment of segments) expect(segment.text.length).toBeLessThanOrEqual(MAX_SEGMENT);
    expect(segments[0]?.text.endsWith(',')).toBe(true);
    expectPositions(text, segments);
    expect(texts(segments).join(' ')).toBe(text);
  });

  it('cuts text with no breaks at all without splitting a surrogate pair', () => {
    const text = `a${'😀'.repeat(400)}`;
    const segments = splitSentences(text, fallbackSegmenter);
    for (const segment of segments) {
      expect(segment.text.length).toBeLessThanOrEqual(MAX_SEGMENT);
      expect(segment.text).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
    }
    expect(texts(segments).join('')).toBe(text);
  });

  it('splits 100 KB of text quickly and completely', () => {
    const text = 'This is one sentence of a long text. '.repeat(2800);
    const started = performance.now();
    const segments = splitSentences(text);
    expect(segments).toHaveLength(2800);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('uses the platform splitter by default', () => {
    expect(texts(splitSentences('One. Two.'))).toEqual(['One.', 'Two.']);
  });
});

const voice = (patch: Partial<VoiceInfo> & { name: string }): VoiceInfo => ({
  voiceURI: patch.name,
  lang: 'en-US',
  localService: true,
  default: false,
  ...patch,
});

describe('orderVoices', () => {
  const list = [
    voice({ name: 'Zed', lang: 'de-DE' }),
    voice({ name: 'Ana', lang: 'es-ES' }),
    voice({ name: 'Kate', lang: 'en-GB' }),
    voice({ name: 'Cloud', lang: 'en-US', localService: false }),
    voice({ name: 'Sam', lang: 'en-US' }),
    voice({ name: 'Alex', lang: 'en_US', default: true }),
  ];

  it('puts the exact language first, then the same language, then the rest', () => {
    expect(orderVoices(list, 'en-US', false).map((item) => item.name)).toEqual([
      'Alex',
      'Sam',
      'Kate',
      'Zed',
      'Ana',
    ]);
  });

  it('hides online voices unless they are allowed', () => {
    expect(orderVoices(list, 'en-US', false).some((item) => !item.localService)).toBe(false);
    expect(orderVoices(list, 'en-US', true).map((item) => item.name)).toContain('Cloud');
  });

  it('copes with an empty list and an unusual language tag', () => {
    expect(orderVoices([], 'fr', false)).toEqual([]);
    expect(orderVoices(list, '', false)).toHaveLength(5);
  });
});

describe('pickVoice', () => {
  const list = [voice({ name: 'A' }), voice({ name: 'B', default: true }), voice({ name: 'C' })];

  it('prefers the voice asked for, then the default, then the first', () => {
    expect(pickVoice(list, 'C')?.name).toBe('C');
    expect(pickVoice(list, 'gone')?.name).toBe('B');
    expect(pickVoice([voice({ name: 'A' }), voice({ name: 'C' })], '')?.name).toBe('A');
    expect(pickVoice([], 'A')).toBeUndefined();
  });
});
