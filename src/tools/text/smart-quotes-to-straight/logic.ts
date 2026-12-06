import { code } from '@/lib/strings';
import type { Options } from './options';

export type QuoteResult = { output: string; changed: number };

const SINGLE = code`'`;
const DOUBLE = code`"`;
const OPEN_SINGLE = '‘';
const CLOSE_SINGLE = '’';
const OPEN_DOUBLE = '“';
const CLOSE_DOUBLE = '”';
const EM_DASH = '—';
const EN_DASH = '–';
const ELLIPSIS = '…';

/** Typographic characters and the ASCII each one is typed as. Primes become ' and ". */
const STRAIGHT_QUOTES: Record<string, string> = {
  '‘': SINGLE,
  '’': SINGLE,
  '‚': SINGLE,
  '‛': SINGLE,
  '′': SINGLE,
  '“': DOUBLE,
  '”': DOUBLE,
  '„': DOUBLE,
  '‟': DOUBLE,
  '″': DOUBLE,
};

const STRAIGHT_DASHES: Record<string, string> = {
  '‐': code`-`,
  '‑': code`-`,
  '‒': code`-`,
  '–': code`-`,
  '−': code`-`,
  '—': code`--`,
  '―': code`--`,
};

function straighten(text: string, options: Options): QuoteResult {
  let changed = 0;
  let output = '';
  for (const char of text) {
    const replacement =
      (options.quotes ? STRAIGHT_QUOTES[char] : undefined) ??
      (options.dashes ? STRAIGHT_DASHES[char] : undefined) ??
      (options.ellipses && char === ELLIPSIS ? code`...` : undefined);
    if (replacement === undefined) {
      output += char;
    } else {
      output += replacement;
      changed += 1;
    }
  }
  return { output, changed };
}

/** After these, a quote opens: nothing, white space, opening brackets, dashes and other quotes. */
const OPENS_AFTER = /[\s([{<—–\-‘“/]/u;
/** Words that start with an apostrophe in place of dropped letters: 'tis, 'em, rock 'n' roll. */
const ELISION = /^(?:\d\d(?![\p{L}\p{N}])|\d\ds\b|(?:tis|twas|em|cause|til|n)(?![\p{L}]))/iu;

function curl(text: string, options: Options): QuoteResult {
  let working = text;
  let changed = 0;

  if (options.dashes) {
    // Three or two hyphens make an em dash; a hyphen with a space on each side an en dash.
    working = working.replace(/-{2,3}| - /g, (match) => {
      if (match === code` - `) {
        changed += 1;
        return code` ${EN_DASH} `;
      }
      changed += match.length;
      return EM_DASH;
    });
  }
  if (options.ellipses) {
    working = working.replace(/\.\.\./g, () => {
      changed += 3;
      return ELLIPSIS;
    });
  }
  if (!options.quotes) return { output: working, changed };

  const chars = Array.from(working);
  let output = '';
  // The character written before, after curling, so a quote nested right after an opening
  // quote ("'Hi,' she said") opens too.
  let before: string | undefined;
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] ?? '';
    if (char !== SINGLE && char !== DOUBLE) {
      output += char;
      before = char;
      continue;
    }
    const opening = before === undefined || OPENS_AFTER.test(before);
    let curled: string;
    if (char === DOUBLE) {
      curled = opening ? OPEN_DOUBLE : CLOSE_DOUBLE;
    } else if (!opening) {
      curled = CLOSE_SINGLE;
    } else {
      const ahead = chars.slice(index + 1, index + 6).join('');
      curled = ELISION.test(ahead) ? CLOSE_SINGLE : OPEN_SINGLE;
    }
    output += curled;
    before = curled;
    changed += 1;
  }
  return { output, changed };
}

export function convertQuotes(text: string, options: Options): QuoteResult {
  return options.direction === 'curl' ? curl(text, options) : straighten(text, options);
}
