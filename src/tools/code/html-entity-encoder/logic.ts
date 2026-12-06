import { code } from '@/lib/strings';
import type { Options } from './options';

/**
 * Names for the characters HTML 4 defined entities for: the set every browser and HTML library
 * understands. HTML5 adds about two thousand more, which decoding handles through the browser's
 * own parser; for encoding, these cover the characters people actually write by name.
 * Each block lists names for consecutive code points starting at the given one ("-" skips one).
 */
const NAME_BLOCKS: readonly (readonly [number, string])[] = [
  [
    0xa0,
    code`nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml`,
  ],
  [0x152, code`OElig oelig`],
  [0x160, code`Scaron scaron`],
  [0x178, code`Yuml`],
  [0x192, code`fnof`],
  [0x2c6, code`circ`],
  [0x2dc, code`tilde`],
  [
    0x391,
    code`Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon Phi Chi Psi Omega`,
  ],
  [
    0x3b1,
    code`alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega`,
  ],
  [0x3d1, code`thetasym upsih`],
  [0x3d6, code`piv`],
  [0x2002, code`ensp emsp`],
  [0x2009, code`thinsp`],
  [0x200c, code`zwnj zwj lrm rlm`],
  [0x2013, code`ndash mdash`],
  [0x2018, code`lsquo rsquo sbquo - ldquo rdquo bdquo - dagger Dagger bull`],
  [0x2026, code`hellip`],
  [0x2030, code`permil - prime Prime`],
  [0x2039, code`lsaquo rsaquo`],
  [0x203e, code`oline`],
  [0x2044, code`frasl`],
  [0x20ac, code`euro`],
  [0x2111, code`image`],
  [0x2118, code`weierp`],
  [0x211c, code`real`],
  [0x2122, code`trade`],
  [0x2135, code`alefsym`],
  [0x2190, code`larr uarr rarr darr harr`],
  [0x21b5, code`crarr`],
  [0x21d0, code`lArr uArr rArr dArr hArr`],
  [0x2200, code`forall - part exist - empty - nabla isin notin - ni - - - prod - sum minus`],
  [0x2217, code`lowast - - radic - - prop infin - ang`],
  [0x2227, code`and or cap cup int`],
  [0x2234, code`there4`],
  [0x223c, code`sim`],
  [0x2245, code`cong - - asymp`],
  [0x2260, code`ne equiv - - le ge`],
  [0x2282, code`sub sup nsub - sube supe`],
  [0x2295, code`oplus - otimes`],
  [0x22a5, code`perp`],
  [0x22c5, code`sdot`],
  [0x2308, code`lceil rceil lfloor rfloor`],
  [0x25ca, code`loz`],
  [0x2660, code`spades - - clubs - hearts diams`],
  [0x27e8, code`lang rang`],
];

/** Code point to entity name, for the named encoding mode. */
export const ENTITY_NAMES: ReadonlyMap<number, string> = (() => {
  const map = new Map<number, string>();
  for (const [start, names] of NAME_BLOCKS) {
    names.split(' ').forEach((name, offset) => {
      if (name !== '-') map.set(start + offset, name);
    });
  }
  return map;
})();

/** How the HTML parser reads &#128; to &#159;: as Windows-1252, not as C1 controls. */
const WINDOWS_1252: ReadonlyMap<number, number> = new Map([
  [0x80, 0x20ac],
  [0x82, 0x201a],
  [0x83, 0x0192],
  [0x84, 0x201e],
  [0x85, 0x2026],
  [0x86, 0x2020],
  [0x87, 0x2021],
  [0x88, 0x02c6],
  [0x89, 0x2030],
  [0x8a, 0x0160],
  [0x8b, 0x2039],
  [0x8c, 0x0152],
  [0x8e, 0x017d],
  [0x91, 0x2018],
  [0x92, 0x2019],
  [0x93, 0x201c],
  [0x94, 0x201d],
  [0x95, 0x2022],
  [0x96, 0x2013],
  [0x97, 0x2014],
  [0x98, 0x02dc],
  [0x99, 0x2122],
  [0x9a, 0x0161],
  [0x9b, 0x203a],
  [0x9c, 0x0153],
  [0x9e, 0x017e],
  [0x9f, 0x0178],
]);

export type EncodeOptions = Pick<Options, 'mode' | 'base' | 'quotes'>;
export type EncodeResult = { output: string; encoded: number; loneSurrogates: number };

function numericReference(codePoint: number, base: Options['base']): string {
  return base === 'hex' ? code`&#x${codePoint.toString(16).toUpperCase()};` : code`&#${codePoint};`;
}

const MARKUP: ReadonlyMap<string, string> = new Map([
  ['&', code`&amp;`],
  ['<', code`&lt;`],
  ['>', code`&gt;`],
]);

/** Escapes text for HTML. Every mode escapes markup; the others also make the result ASCII. */
export function encodeEntities(text: string, options: EncodeOptions): EncodeResult {
  let output = '';
  let encoded = 0;
  let loneSurrogates = 0;
  for (const char of text) {
    const markup = MARKUP.get(char);
    if (markup) {
      output += markup;
      encoded += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      if (options.quotes) {
        output += char === '"' ? code`&quot;` : numericReference(0x27, options.base);
        encoded += 1;
      } else {
        output += char;
      }
      continue;
    }
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint < 0x80 || options.mode === 'minimal') {
      output += char;
      continue;
    }
    // A lone surrogate is not a character; a reference to it would decode as U+FFFD.
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
      output += char;
      loneSurrogates += 1;
      continue;
    }
    const name = options.mode === 'named' ? ENTITY_NAMES.get(codePoint) : undefined;
    output += name ? code`&${name};` : numericReference(codePoint, options.base);
    encoded += 1;
  }
  return { output, encoded, loneSurrogates };
}

/**
 * Resolves named references, each written as it appears ("&amp;", "&copy", "&notit;"), to the
 * text an HTML parser produces for it in body text. Returns one string per token, in order.
 */
export type NamedResolver = (tokens: readonly string[]) => readonly string[];

/** The text the HTML parser produces for a numeric reference to this code point. */
export function numericToText(codePoint: number): string {
  if (codePoint === 0 || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
    return '�';
  }
  return String.fromCodePoint(WINDOWS_1252.get(codePoint) ?? codePoint);
}

const REFERENCE = /&(?:#[xX]([0-9a-fA-F]+);?|#([0-9]+);?|[A-Za-z][A-Za-z0-9]*;?)/g;
const MARKUP_TEXT = new Set(['&', '<', '>', '"', "'"]);

export type DecodeOptions = Pick<Options, 'keepMarkup'>;
export type DecodeResult = { output: string; decoded: number };

function parseCodePoint(digits: string, radix: number): number {
  // Anything this long is past U+10FFFF however it is written; spare parseInt the work.
  const significant = digits.replace(/^0+/, '');
  if (significant.length > 8) return 0x110000;
  return Number.parseInt(significant || '0', radix);
}

/** Turns character references back into characters, exactly as an HTML parser reads body text. */
export function decodeEntities(
  text: string,
  options: DecodeOptions,
  resolveNamed: NamedResolver,
): DecodeResult {
  const named = new Map<string, string>();
  for (const match of text.matchAll(REFERENCE)) {
    if (match[1] === undefined && match[2] === undefined) named.set(match[0], match[0]);
  }
  if (named.size > 0) {
    const tokens = [...named.keys()];
    const resolved = resolveNamed(tokens);
    tokens.forEach((token, index) => named.set(token, resolved[index] ?? token));
  }

  let decoded = 0;
  const output = text.replace(REFERENCE, (token: string, hex?: string, decimal?: string) => {
    let result: string;
    if (hex !== undefined) result = numericToText(parseCodePoint(hex, 16));
    else if (decimal !== undefined) result = numericToText(parseCodePoint(decimal, 10));
    else result = named.get(token) ?? token;
    if (result === token) return token;
    if (options.keepMarkup && MARKUP_TEXT.has(result.charAt(0))) return token;
    decoded += 1;
    return result;
  });
  return { output, decoded };
}

export type Converted = { output: string; counted: number; loneSurrogates: number };

export function convert(text: string, options: Options, resolveNamed: NamedResolver): Converted {
  if (options.direction === 'encode') {
    const { output, encoded, loneSurrogates } = encodeEntities(text, options);
    return { output, counted: encoded, loneSurrogates };
  }
  const { output, decoded } = decodeEntities(text, options, resolveNamed);
  return { output, counted: decoded, loneSurrogates: 0 };
}
