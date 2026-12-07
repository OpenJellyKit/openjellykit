import data from 'unicode-emoji-json/data-by-emoji.json';
import { describe, expect, it, vi } from 'vitest';
import { singular } from '@/lib/search';
import {
  bare,
  buildCatalog,
  displayName,
  emojiCodes,
  emojiReadout,
  fold,
  GROUP_KEYS,
  groupKey,
  groupLabel,
  isSequence,
  judgeGlyph,
  nameWords,
  nextIndex,
  searchEmoji,
  withTone,
  type Emoji,
  type EmojiData,
} from './logic';
import { s } from './strings';

const catalog = buildCatalog(data as EmojiData);

function find(char: string): Emoji {
  const emoji = catalog.emoji.find((entry) => entry.char === char);
  if (!emoji) throw new Error(`missing ${char}`);
  return emoji;
}

function named(name: string): Emoji {
  const emoji = catalog.emoji.find((entry) => entry.name === name);
  if (!emoji) throw new Error(`missing ${name}`);
  return emoji;
}

function names(list: Emoji[]): string[] {
  return list.map((emoji) => emoji.name);
}

// Node's own Unicode data knows every recommended (RGI) emoji sequence up to its version, so it
// checks the toned forms independently of the rule that builds them.
const RGI = new RegExp('^\\p{RGI_Emoji}$', 'v');
const NODE_EMOJI = Number.parseFloat(process.versions.unicode ?? '0');

describe('buildCatalog', () => {
  it('keeps every emoji of the data, in order, in its groups', () => {
    expect(catalog.emoji.length).toBe(Object.keys(data).length);
    expect(catalog.emoji.length).toBeGreaterThan(1900);
    expect(catalog.emoji[0]?.char).toBe('😀');
    expect(catalog.groups.map((group) => group.key)).toEqual(GROUP_KEYS);
    expect(GROUP_KEYS).toEqual([
      'smileys-emotion',
      'people-body',
      'animals-nature',
      'food-drink',
      'travel-places',
      'activities',
      'objects',
      'symbols',
      'flags',
    ]);
    const total = catalog.groups.reduce((sum, group) => sum + group.emoji.length, 0);
    expect(total).toBe(catalog.emoji.length);
  });

  it('labels every group of the data in its own words', () => {
    const labels = [
      s.groupSmileys,
      s.groupPeople,
      s.groupAnimals,
      s.groupFood,
      s.groupTravel,
      s.groupActivities,
      s.groupObjects,
      s.groupSymbols,
      s.groupFlags,
    ];
    expect(catalog.groups.map((group) => groupLabel(group))).toEqual(labels);
    expect(groupLabel({ key: 'component', name: 'Component', emoji: [] })).toBe('Component');
    expect(groupLabel({ key: '__proto__', name: 'Odd', emoji: [] })).toBe('Odd');
  });

  it('finds the single code points that take a tone from the data alone', () => {
    expect(catalog.bases.has(0x1f44b)).toBe(true); // waving hand
    expect(catalog.bases.has(0x1f9d1)).toBe(true); // person
    expect(catalog.bases.has(0x1f600)).toBe(false); // grinning face
    expect(catalog.bases.has(0x2764)).toBe(false); // red heart
  });

  it('records versions, slugs and tone versions', () => {
    const wave = find('👋');
    expect(wave).toMatchObject({ name: 'waving hand', slug: 'waving_hand', version: '0.6' });
    expect(wave.toneVersion).toBe('1.0');
    expect(find('😀').toneVersion).toBeNull();
    expect(find('🤝').toneVersion).toBe('14.0');
  });

  it('skips malformed records', () => {
    const odd = buildCatalog({
      '😀': {
        name: 'grinning face',
        slug: 'grinning_face',
        group: 'Smileys & Emotion',
        emoji_version: '1.0',
        skin_tone_support: false,
      },
      x: null as unknown as EmojiData[string],
      y: { name: 3 } as unknown as EmojiData[string],
    });
    expect(names(odd.emoji)).toEqual(['grinning face']);
  });

  it('is empty for empty data', () => {
    const empty = buildCatalog({});
    expect(empty.emoji).toEqual([]);
    expect(empty.groups).toEqual([]);
    expect(searchEmoji(empty, 'cat')).toEqual([]);
  });
});

describe('withTone', () => {
  it('adds the modifier after a single hand', () => {
    expect(withTone(find('👋'), 'medium', catalog)).toBe('👋🏽');
    expect(withTone(find('👋'), 'light', catalog)).toBe('👋\u{1F3FB}');
    expect(withTone(find('👋'), 'dark', catalog)).toBe('👋\u{1F3FF}');
  });

  it('leaves the default and emoji without tones alone', () => {
    expect(withTone(find('👋'), 'none', catalog)).toBe('👋');
    expect(withTone(find('😀'), 'dark', catalog)).toBe('😀');
    const family = named('family man, woman, boy');
    expect(withTone(family, 'medium', catalog)).toBe(family.char);
  });

  it('replaces the variation selector after a base', () => {
    // ☝️ is U+261D U+FE0F; toned it is U+261D U+1F3FD.
    expect(withTone(find('☝️'), 'medium', catalog)).toBe('☝\u{1F3FD}');
    expect(withTone(named('man golfing'), 'dark', catalog)).toBe('\u{1F3CC}\u{1F3FF}‍♂️');
  });

  it('gives two people the same tone and leaves the handshake between them', () => {
    expect(withTone(named('people holding hands'), 'medium', catalog)).toBe(
      '\u{1F9D1}\u{1F3FD}‍\u{1F91D}‍\u{1F9D1}\u{1F3FD}',
    );
    expect(withTone(named('kiss woman, man'), 'light', catalog)).toBe(
      '\u{1F469}\u{1F3FB}‍❤️‍\u{1F48B}‍\u{1F468}\u{1F3FB}',
    );
  });

  it('makes only recommended sequences, for every emoji and every tone', () => {
    let checked = 0;
    for (const emoji of catalog.emoji) {
      if (emoji.toneVersion === null || Number(emoji.toneVersion) > NODE_EMOJI) continue;
      for (const tone of ['light', 'medium-light', 'medium', 'medium-dark', 'dark'] as const) {
        const toned = withTone(emoji, tone, catalog);
        expect(RGI.test(toned), `${emoji.name} ${tone}`).toBe(true);
        expect(toned).not.toBe(emoji.char);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });

  it('never splits a toned emoji into two pictures', () => {
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    for (const emoji of catalog.emoji) {
      if (emoji.toneVersion === null) continue;
      const toned = withTone(emoji, 'medium-dark', catalog);
      expect([...segmenter.segment(toned)].length, emoji.name).toBe(1);
    }
  });
});

describe('searchEmoji', () => {
  it('finds by a whole name first, in any case', () => {
    expect(searchEmoji(catalog, 'Grinning Face')[0]?.char).toBe('😀');
    expect(searchEmoji(catalog, 'RED HEART')[0]?.char).toBe('❤️');
  });

  it('finds by a word, a plural and the start of a word', () => {
    expect(names(searchEmoji(catalog, 'cat'))).toContain('cat face');
    expect(names(searchEmoji(catalog, 'cats'))).toContain('cat face');
    expect(names(searchEmoji(catalog, 'cherries'))).toContain('cherries');
    expect(names(searchEmoji(catalog, 'cherry'))).toContain('cherries');
    expect(names(searchEmoji(catalog, 'berries'))).toContain('strawberry');
    expect(names(searchEmoji(catalog, 'boxes'))).toContain('takeout box');
    expect(names(searchEmoji(catalog, 'grin'))).toContain('grinning face');
    expect(names(searchEmoji(catalog, 'smile'))).toContain('smiling face');
  });

  it('finds plurals that the simple suffix rule gets wrong', () => {
    expect(names(searchEmoji(catalog, 'cookies'))).toContain('cookie');
    expect(names(searchEmoji(catalog, 'zombies'))).toContain('zombie');
    expect(names(searchEmoji(catalog, 'leaves'))).toContain('maple leaf');
    expect(names(searchEmoji(catalog, 'knives'))).toContain('kitchen knife');
    expect(names(searchEmoji(catalog, 'wolves'))).toContain('wolf');
    expect(names(searchEmoji(catalog, 'mice'))).toContain('mouse face');
    expect(names(searchEmoji(catalog, 'teeth'))).toContain('tooth');
    expect(names(searchEmoji(catalog, 'feet'))).toContain('foot');
    expect(names(searchEmoji(catalog, 'geese'))).toContain('goose');
    expect(names(searchEmoji(catalog, 'children'))).toContain('child');
    // The regular rules still hold.
    expect(names(searchEmoji(catalog, 'cherries'))).toContain('cherries');
    expect(names(searchEmoji(catalog, 'berries'))).toContain('strawberry');
  });

  it('makes the right singular of plurals ending in -ses, and leaves -us and -is alone', () => {
    // "roses" was cut to "ros", which is part of "crossed" and "across".
    expect(names(searchEmoji(catalog, 'roses')).sort()).toEqual(['rose', 'rosette']);
    expect(names(searchEmoji(catalog, 'houses'))[0]).toBe('houses');
    expect(names(searchEmoji(catalog, 'houses'))).toContain('house');
    expect(names(searchEmoji(catalog, 'horses'))).toContain('horse');
    expect(names(searchEmoji(catalog, 'horses')).every((name) => name.includes('horse'))).toBe(
      true,
    );
    expect(names(searchEmoji(catalog, 'buses'))).toContain('bus');
    expect(names(searchEmoji(catalog, 'buses'))[0]).toBe('bus');
    for (const word of ['cactus', 'octopus', 'tennis', 'hibiscus', 'lotus']) {
      expect(names(searchEmoji(catalog, word))[0], word).toBe(word);
    }
  });

  it('needs every word typed, in any order', () => {
    const found = names(searchEmoji(catalog, 'face cat'));
    expect(found).toContain('cat face');
    expect(found).not.toContain('grinning face');
    expect(found.every((name) => name.includes('cat'))).toBe(true);
  });

  it('finds part of a word from three letters, not from two', () => {
    expect(names(searchEmoji(catalog, 'ball'))).toContain('basketball');
    expect(names(searchEmoji(catalog, 'ba'))).not.toContain('basketball'.replace('basket', 'foot'));
  });

  it('ignores accents, apostrophes and hyphens', () => {
    expect(names(searchEmoji(catalog, 'pinata'))).toContain('piñata');
    expect(names(searchEmoji(catalog, "o'clock")).length).toBeGreaterThan(10);
    expect(names(searchEmoji(catalog, 'cote divoire'))).toContain('flag Côte d’Ivoire');
    expect(names(searchEmoji(catalog, 'upside down'))).toContain('upside-down face');
    expect(names(searchEmoji(catalog, 'upsidedown'))).toContain('upside-down face');
  });

  it('finds by code point', () => {
    expect(names(searchEmoji(catalog, '1F600'))).toEqual(['grinning face']);
    expect(names(searchEmoji(catalog, 'U+1F600'))).toEqual(['grinning face']);
    expect(names(searchEmoji(catalog, '2764'))).toContain('red heart');
    // A word made of hex letters is still a word.
    expect(names(searchEmoji(catalog, 'face')).length).toBeGreaterThan(50);
  });

  it('finds emoji pasted in, in any tone', () => {
    expect(names(searchEmoji(catalog, '😀'))).toEqual(['grinning face']);
    expect(names(searchEmoji(catalog, '👋🏽 🐱'))).toEqual(['waving hand', 'cat face']);
    expect(names(searchEmoji(catalog, '❤'))).toEqual(['red heart']);
    expect(names(searchEmoji(catalog, '#️⃣'))).toEqual(['keycap #']);
  });

  it('still finds pasted emoji sequences when Intl.Segmenter is unavailable', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    try {
      expect(names(searchEmoji(catalog, '😀'))).toEqual(['grinning face']);
      expect(names(searchEmoji(catalog, '👋🏽 🐱'))).toEqual(['waving hand', 'cat face']);
      expect(names(searchEmoji(catalog, '❤'))).toEqual(['red heart']);
      expect(names(searchEmoji(catalog, '#️⃣'))).toEqual(['keycap #']);
      expect(names(searchEmoji(catalog, '👩‍💻'))).toEqual(['woman technologist']);
      expect(names(searchEmoji(catalog, '🇫🇷'))).toEqual(['flag France']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns nothing for empty, blank, punctuation or unknown words', () => {
    expect(searchEmoji(catalog, '')).toEqual([]);
    expect(searchEmoji(catalog, '   \n')).toEqual([]);
    expect(searchEmoji(catalog, '!!!')).toEqual([]);
    expect(searchEmoji(catalog, 'zzqxj')).toEqual([]);
    expect(searchEmoji(catalog, '中文')).toEqual([]);
  });

  it('stays quick on long and hostile queries', () => {
    const started = performance.now();
    searchEmoji(catalog, 'a '.repeat(500));
    searchEmoji(catalog, 'e'.repeat(1000));
    expect(searchEmoji(catalog, '__proto__ constructor')).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('words', () => {
  it('folds text', () => {
    expect(fold('Côte d’Ivoire')).toBe('cote divoire');
    expect(fold('ÅLAND')).toBe('aland');
  });

  it('splits a name into words and joined words', () => {
    expect(nameWords('upside-down face')).toEqual(['upside', 'down', 'face', 'upsidedown']);
    expect(nameWords('flag: United States')).toEqual(['flag', 'united', 'states']);
  });

  it('makes a rough singular', () => {
    expect(singular('cats')).toBe('cat');
    expect(singular('boxes')).toBe('box');
    expect(singular('cherries')).toBe('cherry');
    expect(singular('glasses')).toBe('glass');
    expect(singular('dress')).toBe('dress');
    expect(singular('bus')).toBe('bus');
    expect(singular('roses')).toBe('rose');
    expect(singular('cactus')).toBe('cactus');
    expect(singular('tennis')).toBe('tennis');
  });

  it('makes group keys and display names', () => {
    expect(groupKey('Smileys & Emotion')).toBe('smileys-emotion');
    expect(groupKey('  Flags ')).toBe('flags');
    expect(displayName('grinning face')).toBe('Grinning face');
    expect(displayName('')).toBe('');
  });

  it('strips tones and selectors to compare', () => {
    expect(bare('👋🏽')).toBe('👋');
    expect(bare('❤️')).toBe('❤');
  });
});

describe('emojiCodes', () => {
  it('writes a single astral code point', () => {
    expect(emojiCodes('😀')).toEqual({
      codePoints: 'U+1F600',
      html: '&#x1F600;',
      css: '\\1F600',
      js: '\\u{1F600}',
      json: '\\uD83D\\uDE00',
      utf8: 'F0 9F 98 80',
      count: 1,
    });
  });

  it('writes a sequence with a variation selector and a joiner', () => {
    const codes = emojiCodes('❤️');
    expect(codes.codePoints).toBe('U+2764 U+FE0F');
    expect(codes.html).toBe('&#x2764;&#xFE0F;');
    expect(codes.css).toBe('\\2764\\FE0F');
    expect(codes.json).toBe('\\u2764\\uFE0F');
    expect(codes.utf8).toBe('E2 9D A4 EF B8 8F');
    expect(emojiCodes('👩‍💻').count).toBe(3);
    expect(emojiCodes('©️').codePoints).toBe('U+00A9 U+FE0F');
  });

  it('writes codes that read back to the same emoji, for every emoji', () => {
    for (const emoji of catalog.emoji) {
      const toned = withTone(emoji, 'medium', catalog);
      const codes = emojiCodes(toned);
      expect(JSON.parse(`"${codes.json}"`)).toBe(toned);
      const fromPoints = String.fromCodePoint(
        ...codes.codePoints.split(' ').map((point) => Number.parseInt(point.slice(2), 16)),
      );
      expect(fromPoints).toBe(toned);
      const fromUtf8 = new TextDecoder().decode(
        Uint8Array.from(codes.utf8.split(' ').map((byte) => Number.parseInt(byte, 16))),
      );
      expect(fromUtf8).toBe(toned);
      const fromHtml = codes.html.replace(/&#x([0-9A-F]+);/g, (_, value: string) =>
        String.fromCodePoint(Number.parseInt(value, 16)),
      );
      expect(fromHtml).toBe(toned);
      const fromJs = codes.js.replace(/\\u\{([0-9A-F]+)\}/g, (_, value: string) =>
        String.fromCodePoint(Number.parseInt(value, 16)),
      );
      expect(fromJs).toBe(toned);
    }
  });
});

describe('emojiReadout', () => {
  function rows(readout: ReturnType<typeof emojiReadout>) {
    const section = readout.sections[0];
    if (section?.kind !== 'rows') throw new Error('rows expected');
    return section.rows;
  }

  it('lists every code with copy buttons, in the chosen tone', () => {
    const readout = emojiReadout(find('👋'), 'medium', catalog);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.chosen('waving hand') });
    const value = (label: string) => rows(readout).find((row) => row.label === label)?.value;
    expect(value(s.rowEmoji)).toBe('👋🏽');
    expect(value(s.rowCodePoints)).toBe('U+1F44B U+1F3FD');
    expect(value(s.rowSlug)).toBe('waving_hand');
    expect(value(s.rowGroup)).toBe(s.groupPeople);
    expect(value(s.rowVersion)).toBe(s.versionValue('0.6'));
    expect(value(s.rowToneVersion)).toBe(s.versionValue('1.0'));
  });

  it('has no tone row for an emoji without tones', () => {
    const list = rows(emojiReadout(find('😀'), 'dark', catalog));
    expect(list.some((row) => row.label === s.rowToneVersion)).toBe(false);
    expect(list.find((row) => row.label === s.rowEmoji)?.value).toBe('😀');
  });
});

type Pixel = [number, number, number, number];

function pixels(cells: Pixel[]): Uint8ClampedArray {
  return Uint8ClampedArray.from(cells.flat());
}

describe('judgeGlyph', () => {
  const colour: Pixel[] = Array.from({ length: 40 }, () => [250, 200, 40, 255]);
  const empty: Pixel[] = Array.from({ length: 40 }, () => [0, 0, 0, 0]);

  it('accepts a colour picture that ignores the fill', () => {
    expect(judgeGlyph(pixels(colour), pixels(colour), 24, 24, false)).toBe(true);
  });

  it('tolerates slight noise in the pixels read back', () => {
    const noisy = colour.map(([r, g, b, a]): Pixel => [r - 3, g + 2, b + 1, a]);
    expect(judgeGlyph(pixels(colour), pixels(noisy), 24, 24, false)).toBe(true);
  });

  it('refuses a glyph drawn in the fill colour (a box or a plain symbol)', () => {
    const red = colour.map((): Pixel => [255, 0, 0, 255]);
    const blue = colour.map((): Pixel => [0, 0, 255, 255]);
    expect(judgeGlyph(pixels(red), pixels(blue), 24, 24, false)).toBe(false);
  });

  it('refuses nothing drawn at all', () => {
    expect(judgeGlyph(pixels(empty), pixels(empty), 0, 24, false)).toBe(false);
    expect(judgeGlyph(new Uint8ClampedArray(0), new Uint8ClampedArray(0), 0, 24, false)).toBe(
      false,
    );
  });

  it('refuses a sequence that fell apart into pieces side by side', () => {
    expect(judgeGlyph(pixels(colour), pixels(colour), 50, 24, true)).toBe(false);
    expect(judgeGlyph(pixels(colour), pixels(colour), 30, 24, true)).toBe(true);
    expect(judgeGlyph(pixels(colour), pixels(colour), 50, 24, false)).toBe(true);
  });

  it('tells sequences from single characters', () => {
    expect(isSequence('😀')).toBe(false);
    expect(isSequence('❤️')).toBe(false);
    expect(isSequence('👋🏽')).toBe(true);
    expect(isSequence('🇫🇷')).toBe(true);
  });
});

describe('nextIndex', () => {
  // 10 cells, 4 columns: rows 0-3, 4-7, 8-9.
  it('moves along a row and stops at the ends', () => {
    expect(nextIndex(0, 'ArrowLeft', 10, 4)).toBe(0);
    expect(nextIndex(3, 'ArrowRight', 10, 4)).toBe(4);
    expect(nextIndex(9, 'ArrowRight', 10, 4)).toBe(9);
  });

  it('moves between rows in the same column', () => {
    expect(nextIndex(1, 'ArrowDown', 10, 4)).toBe(5);
    expect(nextIndex(5, 'ArrowDown', 10, 4)).toBe(9);
    expect(nextIndex(6, 'ArrowDown', 10, 4)).toBe(6);
    expect(nextIndex(5, 'ArrowUp', 10, 4)).toBe(1);
    expect(nextIndex(1, 'ArrowUp', 10, 4)).toBe(1);
  });

  it('jumps to the ends and by pages', () => {
    expect(nextIndex(5, 'Home', 10, 4)).toBe(0);
    expect(nextIndex(5, 'End', 10, 4)).toBe(9);
    expect(nextIndex(2, 'PageDown', 100, 4)).toBe(22);
    expect(nextIndex(2, 'PageDown', 10, 4)).toBe(6);
    expect(nextIndex(22, 'PageUp', 100, 4)).toBe(2);
    expect(nextIndex(6, 'PageUp', 100, 4)).toBe(2);
  });

  it('copes with an empty grid, one column and odd input', () => {
    expect(nextIndex(0, 'ArrowDown', 0, 4)).toBe(-1);
    expect(nextIndex(0, 'ArrowDown', 3, 1)).toBe(1);
    expect(nextIndex(50, 'ArrowLeft', 3, 0)).toBe(1);
    expect(nextIndex(-4, 'ArrowRight', 3, 2)).toBe(1);
  });
});
