import { code } from '@/lib/strings';
import type { Options } from './options';

type Table = Readonly<Record<string, string>>;

/** ISO 9:1995: one Latin letter (with diacritics) for each Cyrillic letter, so it can be reversed. */
const ISO9: Table = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ґ: 'g̀',
  д: 'd',
  ѓ: 'ǵ',
  ђ: 'đ',
  е: 'e',
  ё: 'ë',
  є: 'ê',
  ж: 'ž',
  з: 'z',
  ѕ: 'ẑ',
  и: 'i',
  і: 'ì',
  ї: 'ï',
  й: 'j',
  ј: 'ǰ',
  к: 'k',
  л: 'l',
  љ: 'l̂',
  м: 'm',
  н: 'n',
  њ: 'n̂',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'ć',
  ќ: 'ḱ',
  у: 'u',
  ў: 'ŭ',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'č',
  џ: 'd̂',
  ш: 'š',
  щ: 'ŝ',
  ъ: 'ʺ',
  ы: 'y',
  ь: 'ʹ',
  ѣ: 'ě',
  э: 'è',
  ю: 'û',
  я: 'â',
  ѫ: 'ǎ',
  ѳ: 'f̀',
  ѵ: 'ỳ',
};

/** Russian as written in Russian passports since 2014, following ICAO Doc 9303. */
const RUSSIAN: Table = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: 'ie',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'iu',
  я: 'ia',
};

/** Ukrainian national transliteration (Cabinet of Ministers resolution 55, 2010). */
const UKRAINIAN: Table = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ie',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ю: 'iu',
  я: 'ia',
};

/** At the start of a word these Ukrainian letters are written differently. */
const UKRAINIAN_INITIAL: Table = { є: 'ye', ї: 'yi', й: 'y', ю: 'yu', я: 'ya' };

/** Bulgarian official transliteration (Transliteration Act, 2009). */
const BULGARIAN: Table = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sht',
  ъ: 'a',
  ь: 'y',
  ю: 'yu',
  я: 'ya',
};

/** Serbian Cyrillic to the Serbian Latin alphabet (Gajica), letter for letter. */
const SERBIAN: Table = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'đ',
  е: 'e',
  ж: 'ž',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'ć',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'č',
  џ: 'dž',
  ш: 'š',
};

const TABLES: Readonly<Record<Options['cyrillic'], Table>> = {
  ru: RUSSIAN,
  uk: UKRAINIAN,
  bg: BULGARIAN,
  sr: SERBIAN,
  iso9: ISO9,
};

/** Greek letters in the ELOT 743 (ISO 843) transcription, before the two-letter rules. */
const GREEK: Table = {
  α: 'a',
  β: 'v',
  γ: 'g',
  δ: 'd',
  ε: 'e',
  ζ: 'z',
  η: 'i',
  θ: 'th',
  ι: 'i',
  κ: 'k',
  λ: 'l',
  μ: 'm',
  ν: 'n',
  ξ: 'x',
  ο: 'o',
  π: 'p',
  ρ: 'r',
  σ: 's',
  ς: 's',
  τ: 't',
  υ: 'y',
  φ: 'f',
  χ: 'ch',
  ψ: 'ps',
  ω: 'o',
};

const GREEK_VOWELS = new Set(['α', 'ε', 'η', 'ι', 'ο', 'υ', 'ω']);
const GREEK_VOICED = new Set(['β', 'γ', 'δ', 'ζ', 'λ', 'μ', 'ν', 'ρ']);
const GAMMA_PAIRS: Table = { γ: 'ng', ξ: 'nx', χ: 'nch' };
const U_DIPHTHONG: Table = { α: 'a', ε: 'e', η: 'i' };

const CYRILLIC = /[\u0400-\u04ff]/u;
const GREEK_CHAR = /[\u0370-\u03ff\u1f00-\u1fff]/u;
const LETTER = /\p{L}/u;
const UPPER = /\p{Lu}/u;
const APOSTROPHE = /['\u2019\u02bc]/u;

export type Transliterated = {
  output: string;
  /** Cyrillic and Greek letters that were written in Latin. */
  letters: number;
  /** Cyrillic letters the chosen scheme does not cover, written with ISO 9 instead. */
  fallback: number;
  /** Cyrillic and Greek letters no table here covers (Kazakh қ, Greek ϝ), left as written. */
  untouched: number;
};

/** Cyrillic or Greek letters followed by separate accent marks, as some keyboards type them. */
const DECOMPOSED = /[\u0370-\u03ff\u0400-\u04ff\u1f00-\u1fff]\p{M}+/gu;

/** Transliteration output, not words of this tool. */
const BULGARIA_LATIN = code`Bulgaria`;
const BULGARIA = /(^|[^\p{L}])(България|БЪЛГАРИЯ)(?![\p{L}])/gu;

export function transliterate(text: string, options: Options): Transliterated {
  // Only these letters are recomposed (и plus a breve is й); the rest of the text stays as it was.
  let input = text.replace(DECOMPOSED, (letter) => letter.normalize('NFC'));
  if (options.cyrillic === 'bg') {
    // The Act names one exception to its own table: the country is Bulgaria, not Balgaria.
    input = input.replace(
      BULGARIA,
      (_, before: string, word: string) =>
        before + (word === word.toUpperCase() ? BULGARIA_LATIN.toUpperCase() : BULGARIA_LATIN),
    );
  }
  const scheme = options.cyrillic;
  const table = TABLES[scheme];
  const at = (index: number) => (index >= 0 && index < input.length ? input.charAt(index) : '');
  const isLetter = (index: number) => LETTER.test(at(index));
  const isUpper = (index: number) => UPPER.test(at(index));

  /** Greek base letter at `index`, lowercase with accents removed, or '' if it is not one. */
  const greekBase = (index: number) => {
    const char = at(index);
    if (!GREEK_CHAR.test(char)) return '';
    const base = char.normalize('NFD').charAt(0).toLowerCase();
    return GREEK[base] === undefined ? '' : base;
  };
  const hasDiaeresis = (index: number) => at(index).normalize('NFD').includes('\u0308');

  /*
   * A Latin spelling of more than one letter takes the case of its source: "Щ" is "Shch" in a
   * capitalised word and "SHCH" in a word written in capitals.
   */
  const cased = (latin: string, index: number, length: number) => {
    if (!latin || !isUpper(index)) return latin;
    const letters = latin.match(/\p{L}/gu)?.length ?? 0;
    if (letters <= 1) return latin.toUpperCase();
    const allCaps =
      length > 1
        ? isUpper(index + 1)
        : isUpper(index + 1) || (!isLetter(index + 1) && isUpper(index - 1));
    return allCaps ? latin.toUpperCase() : latin.charAt(0).toUpperCase() + latin.slice(1);
  };

  const wordStart = (index: number) => {
    // An apostrophe inside a Ukrainian word does not start a new word: "п'ять" is "piat".
    if (APOSTROPHE.test(at(index - 1)) && isLetter(index - 2)) return false;
    return !isLetter(index - 1);
  };

  let output = '';
  let letters = 0;
  let fallback = 0;
  let untouched = 0;
  let index = 0;
  while (index < input.length) {
    const char = input.charAt(index);

    if (CYRILLIC.test(char)) {
      const lower = char.toLowerCase();
      let latin: string | undefined;
      if (scheme === 'uk') {
        if (UKRAINIAN_INITIAL[lower] !== undefined && wordStart(index)) {
          latin = UKRAINIAN_INITIAL[lower];
        } else if (lower === 'г' && at(index - 1).toLowerCase() === 'з') {
          // зг is written zgh, so that it is not read as the letter ж (zh).
          latin = 'gh';
        }
      } else if (scheme === 'bg' && lower === 'я') {
        // A final -ия is written -ia: София is Sofia, not Sofiya.
        if (at(index - 1).toLowerCase() === 'и' && !isLetter(index + 1)) latin = 'a';
      }
      latin ??= table[lower];
      if (latin === undefined) {
        latin = ISO9[lower];
        if (latin !== undefined) fallback += 1;
      }
      if (latin === undefined) {
        if (LETTER.test(char)) untouched += 1;
        output += char;
      } else {
        letters += 1;
        output += cased(latin, index, 1).normalize('NFC');
      }
      index += 1;
      continue;
    }

    if (scheme === 'uk' && APOSTROPHE.test(char)) {
      // The apostrophe between a consonant and a soft vowel is not written in Latin.
      if (CYRILLIC.test(at(index - 1)) && CYRILLIC.test(at(index + 1))) {
        index += 1;
        continue;
      }
    }

    const base = greekBase(index);
    if (base) {
      const next = greekBase(index + 1);
      let latin = GREEK[base] ?? '';
      let length = 1;
      const diphthong = U_DIPHTHONG[base];
      if (diphthong !== undefined && next === 'υ' && !hasDiaeresis(index + 1)) {
        // αυ, ευ, ηυ: v before a vowel or a voiced consonant, f before a voiceless one or at the end.
        const after = greekBase(index + 2);
        const voiced = after !== '' && (GREEK_VOWELS.has(after) || GREEK_VOICED.has(after));
        latin = diphthong + (voiced ? 'v' : 'f');
        length = 2;
      } else if (base === 'ο' && next === 'υ' && !hasDiaeresis(index + 1)) {
        latin = 'ou';
        length = 2;
      } else if (base === 'μ' && next === 'π') {
        // μπ is b at the start or end of a word and mp inside it.
        const edge = greekBase(index - 1) === '' || greekBase(index + 2) === '';
        latin = edge ? 'b' : 'mp';
        length = 2;
      } else if (base === 'γ' && GAMMA_PAIRS[next] !== undefined) {
        latin = GAMMA_PAIRS[next] ?? latin;
        length = 2;
      }
      letters += length;
      output += cased(latin, index, length);
      index += length;
      continue;
    }

    if (GREEK_CHAR.test(char) && LETTER.test(char)) untouched += 1;
    // The Greek question mark looks like a semicolon and means "?".
    output += char === '\u037e' ? '?' : char;
    index += 1;
  }
  return { output, letters, fallback, untouched };
}

export type Notice =
  | { kind: 'untouchedAndFallback'; tone: 'warn' }
  | { kind: 'untouched'; tone: 'warn' }
  | { kind: 'nothing'; tone: 'neutral' }
  | { kind: 'fallback'; tone: 'warn' }
  | { kind: 'converted'; tone: 'info' };

/** Which notice a result calls for, kept here so it is tested; the words are in strings.ts. */
export function noticeFor(result: Transliterated): Notice {
  if (result.untouched > 0) {
    return result.fallback > 0
      ? { kind: 'untouchedAndFallback', tone: 'warn' }
      : { kind: 'untouched', tone: 'warn' };
  }
  if (result.letters === 0) return { kind: 'nothing', tone: 'neutral' };
  if (result.fallback > 0) return { kind: 'fallback', tone: 'warn' };
  return { kind: 'converted', tone: 'info' };
}
