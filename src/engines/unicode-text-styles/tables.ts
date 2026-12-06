/*
 * Character tables for the styles. Everything is written as code points so
 * that the source stays readable in any editor and no look-alike character
 * can slip in unnoticed. The tests check every mapped letter against the
 * Unicode compatibility decomposition (NFKC) wherever one exists.
 */

const A = 0x41;
const LOWER_A = 0x61;
const DIGIT_0 = 0x30;

export type CharMap = ReadonlyMap<string, string>;

function cp(code: number): string {
  return String.fromCodePoint(code);
}

/**
 * A style from the Mathematical Alphanumeric Symbols block: 26 capitals then 26
 * small letters from `base`, digits from `digitBase`, with the letters Unicode
 * had already encoded elsewhere (mostly Letterlike Symbols) given as `holes`.
 */
function mathStyle(base: number, digitBase?: number, holes: Record<string, number> = {}): CharMap {
  const map = new Map<string, string>();
  for (let i = 0; i < 26; i++) {
    const upper = cp(A + i);
    const lower = cp(LOWER_A + i);
    map.set(upper, cp(holes[upper] ?? base + i));
    map.set(lower, cp(holes[lower] ?? base + 26 + i));
  }
  if (digitBase !== undefined) {
    for (let i = 0; i < 10; i++) map.set(cp(DIGIT_0 + i), cp(digitBase + i));
  }
  return map;
}

function lettersFrom(upperBase: number | null, lowerBase: number | null): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < 26; i++) {
    if (upperBase !== null) map.set(cp(A + i), cp(upperBase + i));
    if (lowerBase !== null) map.set(cp(LOWER_A + i), cp(lowerBase + i));
  }
  return map;
}

/** Small letters use the capital form, for blocks that only encode capitals. */
function capitalsOnly(upperBase: number): Map<string, string> {
  const map = lettersFrom(upperBase, null);
  for (let i = 0; i < 26; i++) map.set(cp(LOWER_A + i), cp(upperBase + i));
  return map;
}

function fromPairs(pairs: ReadonlyArray<readonly [string, number]>): Map<string, string> {
  return new Map(pairs.map(([from, to]) => [from, cp(to)]));
}

function withDigits(map: Map<string, string>, zero: number, oneToNine: number): CharMap {
  map.set('0', cp(zero));
  for (let i = 1; i <= 9; i++) map.set(cp(DIGIT_0 + i), cp(oneToNine + i - 1));
  return map;
}

const SCRIPT_HOLES = {
  B: 0x212c,
  E: 0x2130,
  F: 0x2131,
  H: 0x210b,
  I: 0x2110,
  L: 0x2112,
  M: 0x2133,
  R: 0x211b,
  e: 0x212f,
  g: 0x210a,
  o: 0x2134,
};
const FRAKTUR_HOLES = { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 };
const DOUBLE_STRUCK_HOLES = {
  C: 0x2102,
  H: 0x210d,
  N: 0x2115,
  P: 0x2119,
  Q: 0x211a,
  R: 0x211d,
  Z: 0x2124,
};

export const MAPPED_STYLES = {
  bold: mathStyle(0x1d400, 0x1d7ce),
  italic: mathStyle(0x1d434, undefined, { h: 0x210e }),
  boldItalic: mathStyle(0x1d468),
  sans: mathStyle(0x1d5a0, 0x1d7e2),
  sansBold: mathStyle(0x1d5d4, 0x1d7ec),
  sansItalic: mathStyle(0x1d608),
  sansBoldItalic: mathStyle(0x1d63c),
  script: mathStyle(0x1d49c, undefined, SCRIPT_HOLES),
  boldScript: mathStyle(0x1d4d0),
  fraktur: mathStyle(0x1d504, undefined, FRAKTUR_HOLES),
  boldFraktur: mathStyle(0x1d56c),
  doubleStruck: mathStyle(0x1d538, 0x1d7d8, DOUBLE_STRUCK_HOLES),
  monospace: mathStyle(0x1d670, 0x1d7f6),
  circled: withDigits(lettersFrom(0x24b6, 0x24d0), 0x24ea, 0x2460),
  negativeCircled: withDigits(capitalsOnly(0x1f150), 0x24ff, 0x2776),
  squared: capitalsOnly(0x1f130) as CharMap,
  negativeSquared: capitalsOnly(0x1f170) as CharMap,
  parenthesized: withDigits(lettersFrom(0x1f110, 0x249c), 0x30, 0x2474),
  fullwidth: (() => {
    const map = new Map<string, string>([[' ', cp(0x3000)]]);
    for (let code = 0x21; code <= 0x7e; code++) map.set(cp(code), cp(code + 0xfee0));
    return map as CharMap;
  })(),
  // Unicode has no small capital X, and few fonts draw the small capital Q
  // (U+A7AF, added in 2018); both stay ordinary small letters.
  smallCaps: fromPairs([
    ['a', 0x1d00],
    ['b', 0x0299],
    ['c', 0x1d04],
    ['d', 0x1d05],
    ['e', 0x1d07],
    ['f', 0xa730],
    ['g', 0x0262],
    ['h', 0x029c],
    ['i', 0x026a],
    ['j', 0x1d0a],
    ['k', 0x1d0b],
    ['l', 0x029f],
    ['m', 0x1d0d],
    ['n', 0x0274],
    ['o', 0x1d0f],
    ['p', 0x1d18],
    ['r', 0x0280],
    ['s', 0xa731],
    ['t', 0x1d1b],
    ['u', 0x1d1c],
    ['v', 0x1d20],
    ['w', 0x1d21],
    ['y', 0x028f],
    ['z', 0x1d22],
  ]) as CharMap,
  // Few fonts draw the superscript small q (U+107A5); it stays as it is.
  superscript: fromPairs([
    ['a', 0x1d43],
    ['b', 0x1d47],
    ['c', 0x1d9c],
    ['d', 0x1d48],
    ['e', 0x1d49],
    ['f', 0x1da0],
    ['g', 0x1d4d],
    ['h', 0x02b0],
    ['i', 0x2071],
    ['j', 0x02b2],
    ['k', 0x1d4f],
    ['l', 0x02e1],
    ['m', 0x1d50],
    ['n', 0x207f],
    ['o', 0x1d52],
    ['p', 0x1d56],
    ['r', 0x02b3],
    ['s', 0x02e2],
    ['t', 0x1d57],
    ['u', 0x1d58],
    ['v', 0x1d5b],
    ['w', 0x02b7],
    ['x', 0x02e3],
    ['y', 0x02b8],
    ['z', 0x1dbb],
    ['0', 0x2070],
    ['1', 0x00b9],
    ['2', 0x00b2],
    ['3', 0x00b3],
    ['4', 0x2074],
    ['5', 0x2075],
    ['6', 0x2076],
    ['7', 0x2077],
    ['8', 0x2078],
    ['9', 0x2079],
    ['+', 0x207a],
    ['-', 0x207b],
    ['=', 0x207c],
    ['(', 0x207d],
    [')', 0x207e],
  ]) as CharMap,
} satisfies Record<string, CharMap>;

/**
 * Rotated look-alikes. Characters that look the same upside down (o, s, x, z,
 * H, I, N, O, S, X, Z, 0, 8) are absent and pass through unchanged. Look-alikes
 * from right-to-left scripts are avoided on purpose: they would reorder the
 * line around them.
 */
export const FLIP: CharMap = fromPairs([
  ['a', 0x0250],
  ['b', 0x71],
  ['c', 0x0254],
  ['d', 0x70],
  ['e', 0x01dd],
  ['f', 0x025f],
  ['g', 0x0183],
  ['h', 0x0265],
  ['i', 0x1d09],
  ['j', 0x027e],
  ['k', 0x029e],
  ['m', 0x026f],
  ['n', 0x75],
  ['p', 0x64],
  ['q', 0x62],
  ['r', 0x0279],
  ['t', 0x0287],
  ['u', 0x6e],
  ['v', 0x028c],
  ['w', 0x028d],
  ['y', 0x028e],
  ['A', 0x2200],
  ['B', 0xa4ed],
  ['C', 0x0186],
  ['D', 0xa4f7],
  ['E', 0x018e],
  ['F', 0x2132],
  ['G', 0x2141],
  ['J', 0x017f],
  ['K', 0xa4d8],
  ['L', 0xa4f6],
  ['M', 0x57],
  ['P', 0x0500],
  ['Q', 0x00d2],
  ['R', 0xa4e4],
  ['T', 0xa4d5],
  ['U', 0xa4f5],
  ['V', 0x039b],
  ['W', 0x4d],
  ['Y', 0x2144],
  ['1', 0x0196],
  ['2', 0x218a],
  ['3', 0x218b],
  ['4', 0x3123],
  ['5', 0x03db],
  ['6', 0x39],
  ['7', 0x3125],
  ['9', 0x36],
  ['.', 0x02d9],
  [',', 0x27],
  ["'", 0x2c],
  ['"', 0x201e],
  ['?', 0xbf],
  ['!', 0xa1],
  ['(', 0x29],
  [')', 0x28],
  ['[', 0x5d],
  [']', 0x5b],
  ['{', 0x7d],
  ['}', 0x7b],
  ['<', 0x3e],
  ['>', 0x3c],
  ['_', 0x203e],
  ['&', 0x214b],
  [';', 0x2e35],
]);

/** Combining marks drawn through, under or over the character before them. */
export const MARKS = {
  strikethrough: 0x0336,
  underline: 0x0332,
  doubleUnderline: 0x0333,
  slash: 0x0338,
  overline: 0x0305,
} as const;

/** Marks the plain-text conversion removes: these, plus the short stroke and short slash. */
export const STRIPPABLE_MARKS: ReadonlySet<number> = new Set([
  ...Object.values(MARKS),
  0x0335,
  0x0337,
]);

/**
 * Styled forms with no compatibility decomposition, so NFKC leaves them alone:
 * small capitals, negative circled and squared letters, dingbat digits.
 */
export function plainOverrides(): Map<string, string> {
  const map = new Map<string, string>();
  const add = (styles: CharMap) => {
    for (const [plain, styled] of styles) {
      if (styled.normalize('NFKC') === styled && !map.has(styled) && styled !== plain) {
        map.set(styled, plain);
      }
    }
  };
  // Small capitals and superscripts first, so they map back to small letters.
  add(MAPPED_STYLES.smallCaps);
  add(MAPPED_STYLES.superscript);
  for (let i = 0; i < 26; i++) {
    map.set(cp(0x1f150 + i), cp(A + i));
    map.set(cp(0x1f170 + i), cp(A + i));
  }
  map.set(cp(0x24ff), '0');
  for (let i = 0; i < 10; i++) map.set(cp(0x2776 + i), String(i + 1));
  return map;
}
