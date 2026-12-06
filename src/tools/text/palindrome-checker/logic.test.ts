import { describe, expect, it } from 'vitest';
import type { Readout } from '@/lib/readout';
import { checkPalindrome, compareUnits, firstMismatch, longestPalindrome } from './logic';
import type { Options } from './options';

const letters: Options = { compare: 'letters', foldAccents: true, perLine: false };
const strictAccents: Options = { ...letters, foldAccents: false };
const exact: Options = { compare: 'exact', foldAccents: true, perLine: false };
const lines: Options = { ...letters, perLine: true };

const verdict = (text: string, options: Options = letters) =>
  checkPalindrome(text, options).summary?.text;
const isYes = (text: string, options: Options = letters) =>
  firstMismatch(compareUnits(text, options)) < 0;

function rowValue(readout: Readout, label: string): string | undefined {
  for (const section of readout.sections) {
    if (section.kind !== 'rows') continue;
    const row = section.rows.find((r) => r.label === label);
    if (row) return row.value;
  }
  return undefined;
}

describe('known palindromes', () => {
  it('accepts classic phrases, ignoring case and punctuation', () => {
    expect(verdict('A man, a plan, a canal: Panama!')).toBe('Yes, it is a palindrome.');
    expect(isYes('racecar')).toBe(true);
    expect(isYes('Was it a car or a cat I saw?')).toBe(true);
    expect(isYes("Madam, in Eden, I'm Adam.")).toBe(true);
    expect(isYes('Never odd or even')).toBe(true);
    expect(isYes('12321')).toBe(true);
  });

  it('rejects text that is not one', () => {
    expect(verdict('Hello, world')).toBe('No, it is not a palindrome.');
    expect(isYes('palindrome')).toBe(false);
    expect(isYes('12312')).toBe(false);
  });

  it('treats a single character as a palindrome', () => {
    expect(isYes('a')).toBe(true);
    expect(isYes('!a?')).toBe(true);
  });
});

describe('options', () => {
  it('compares every character exactly when asked', () => {
    expect(isYes('Racecar', exact)).toBe(false);
    expect(isYes('racecar', exact)).toBe(true);
    expect(isYes('never odd or even', exact)).toBe(false);
    expect(isYes('ab ba', exact)).toBe(true);
  });

  it('folds accents only when asked', () => {
    expect(isYes('Ésope reste ici et se repose')).toBe(true);
    expect(isYes('éxe')).toBe(true);
    expect(isYes('éxe', strictAccents)).toBe(false);
    expect(isYes('éxé', strictAccents)).toBe(true);
    // Decomposed and precomposed forms are the same letter.
    expect(isYes('éxé', strictAccents)).toBe(true);
    expect(isYes('exé', letters)).toBe(true);
  });

  it('checks each line on its own', () => {
    const readout = checkPalindrome('level\nhello\n\nStep on no pets\n!!!', lines);
    expect(readout.summary?.text).toBe('2 of 3 lines are palindromes.');
    const table = readout.sections[0];
    expect(table?.kind).toBe('table');
    if (table?.kind === 'table') {
      expect(table.rows).toEqual([
        ['1', 'level', 'Yes'],
        ['2', 'hello', 'No'],
        ['4', 'Step on no pets', 'Yes'],
        ['5', '!!!', 'Nothing to compare'],
      ]);
    }
    expect(checkPalindrome('a', lines).summary?.text).toBe('1 of 1 line is a palindrome.');
    expect(checkPalindrome('...', lines).summary?.text).toBe(
      'No line has letters or digits to compare.',
    );
  });

  it('caps the line table and says so', () => {
    const readout = checkPalindrome(Array.from({ length: 600 }, () => 'abba').join('\n'), lines);
    expect(readout.summary?.text).toBe('600 of 600 lines are palindromes.');
    const note = readout.sections[1];
    expect(note).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 500 of 600 lines; the count above covers them all.',
    });
  });
});

describe('Unicode', () => {
  it('compares non-Latin scripts', () => {
    expect(isYes('А роза упала на лапу Азора')).toBe(true);
    expect(isYes('たけやぶやけた')).toBe(true);
    expect(isYes('上海自来水来自海上')).toBe(true);
  });

  it('treats the Greek final sigma as sigma, ignoring case', () => {
    // ς is the lower case of Σ at the end of a word; case folding makes it σ.
    expect(isYes('Σοφός')).toBe(true);
    expect(isYes('σοφος', strictAccents)).toBe(true);
    expect(isYes('σοφος', exact)).toBe(false);
  });

  it('keeps emoji whole in exact mode', () => {
    expect(isYes('👍🏽x👍🏽', exact)).toBe(true);
    expect(isYes('🇯🇵🇫🇷🇯🇵', exact)).toBe(true);
    // Reversing code units would make this look symmetric; graphemes do not.
    expect(isYes('🇯🇵🇵🇯', exact)).toBe(false);
  });

  it('works without a segmenter', () => {
    expect(firstMismatch(compareUnits('Abba!', letters, false))).toBe(-1);
    expect(compareUnits('a😀b', exact, false).map((u) => u.key)).toEqual(['a', '😀', 'b']);
  });
});

describe('details', () => {
  it('says where the first difference is', () => {
    const readout = checkPalindrome('abcxba', letters);
    expect(rowValue(readout, 'First difference')).toBe(
      'Character 3 is “c”, but character 3 from the end is “x”.',
    );
    expect(rowValue(readout, 'Compared')).toBe('abcxba');
    expect(rowValue(readout, 'Backwards')).toBe('abxcba');
  });

  it('finds the longest palindrome inside, in the original text', () => {
    const readout = checkPalindrome('I said: Race car, then left.', letters);
    expect(rowValue(readout, 'Longest palindrome inside')).toBe('Race car');
    expect(rowValue(checkPalindrome('abc', letters), 'Longest palindrome inside')).toBe(
      'None longer than one character.',
    );
  });

  it('reports text with nothing to compare', () => {
    expect(verdict('... !!! ---')).toBe(
      'There are no letters or digits to compare. Choose Every character to compare spaces and punctuation too.',
    );
    expect(verdict('   ', exact)).toBe('Yes, it is a palindrome.');
  });

  it('clips very long values for display', () => {
    const readout = checkPalindrome('a'.repeat(1000), letters);
    expect(rowValue(readout, 'Compared')).toBe('a'.repeat(400) + '…');
    expect(rowValue(readout, 'Characters compared')).toBe('1,000');
  });
});

describe('longest palindrome', () => {
  const units = (text: string) => compareUnits(text, exact);
  const longestOf = (text: string) => {
    const list = units(text);
    const { from, to } = longestPalindrome(list);
    return list
      .slice(from, to + 1)
      .map((u) => u.key)
      .join('');
  };
  const brute = (text: string) => {
    let best = text.slice(0, 1);
    for (let i = 0; i < text.length; i += 1) {
      for (let j = i + best.length + 1; j <= text.length; j += 1) {
        const piece = text.slice(i, j);
        if (piece === [...piece].reverse().join('')) best = piece;
      }
    }
    return best;
  };

  it('matches known answers', () => {
    expect(longestOf('babad')).toBe('bab');
    expect(longestOf('cbbd')).toBe('bb');
    expect(longestOf('forgeeksskeegfor')).toBe('geeksskeeg');
    expect(longestOf('')).toBe('');
  });

  it('agrees with a brute-force search', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let round = 0; round < 300; round += 1) {
      const length = next() % 14;
      let text = '';
      for (let i = 0; i < length; i += 1) text += 'abc'[next() % 3];
      expect(longestOf(text).length).toBe(brute(text).length);
    }
  });

  it('is fast on very large input', () => {
    const big = 'ab'.repeat(250_000) + 'x' + 'ba'.repeat(250_000);
    const start = performance.now();
    const readout = checkPalindrome(big, letters);
    expect(readout.summary?.text).toBe('Yes, it is a palindrome.');
    const skewed = 'ab'.repeat(250_000) + 'xy';
    expect(checkPalindrome(skewed, letters).summary?.text).toBe('No, it is not a palindrome.');
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('is not fooled by hostile keys', () => {
    expect(isYes('__proto__ constructor', exact)).toBe(false);
    expect(longestOf('constructorrotcurtsnoc')).toBe('constructorrotcurtsnoc');
  });
});
