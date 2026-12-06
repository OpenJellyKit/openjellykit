import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { escapeString, shellWords, transform, unescapeString } from './logic';
import { fields, type Language, type Options } from './options';
import { s } from './strings';

const base = defaultValues(fields);
const esc = (text: string, language: Language, extra: Partial<Options> = {}) =>
  escapeString(text, { ...base, language, ...extra });
const un = (text: string, language: Language) => unescapeString(text, language).output;

const LANGUAGES: Language[] = [
  'javascript',
  'java',
  'csharp',
  'python',
  'sql',
  'mysql',
  'csv',
  'shell',
  'regex',
];

const TRICKY = [
  '',
  'plain',
  'She said "it\'s" \\ done',
  'tab\there\nnew line\r\nwindows',
  'ctrl \x00\x01\x07\x1a\x1b\x7f end',
  'café — naïve 日本語 😀 👩‍👩‍👧',
  '0\x000 digits after NUL',
  'C:\\temp\\new\\u0041',
  'line\u2028sep\u2029',
  '$HOME `cmd` ${x} * ? [a]',
  '`quoted`',
  '"double"',
  'a,b;c\td',
  '   spaces   ',
  'regex .*+?^$()[]{}|/ chars',
];

describe('round trips', () => {
  for (const language of LANGUAGES) {
    it(`unescape(escape(x)) is x for ${language}`, () => {
      for (const text of TRICKY) {
        expect(un(esc(text, language), language)).toBe(text);
        expect(un(esc(text, language, { wrap: true }), language)).toBe(text);
        expect(un(esc(text, language, { asciiOnly: true }), language)).toBe(text);
      }
    });
  }

  it('keeps lone surrogates through escaping', () => {
    for (const language of ['javascript', 'java', 'csharp', 'python'] as const) {
      const escaped = esc('a\ud800b', language);
      expect(escaped).toMatch(/\\u[dD]800/);
      expect(un(escaped, language)).toBe('a\ud800b');
    }
  });

  it('handles a megabyte quickly', () => {
    const big = 'x"\\\n😀'.repeat(200_000);
    const started = Date.now();
    for (const language of LANGUAGES) expect(un(esc(big, language), language)).toBe(big);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

describe('JavaScript', () => {
  it('escapes quotes, backslashes and controls', () => {
    expect(esc('a"b\'c\\d\n', 'javascript')).toBe('a\\"b\\\'c\\\\d\\n');
    expect(esc('\x00' + '1', 'javascript')).toBe('\\x001');
    expect(esc('\u2028', 'javascript')).toBe('\\u2028');
    expect(esc('é', 'javascript')).toBe('é');
    expect(esc('`${x}` $5 {}', 'javascript')).toBe('\\`\\${x}\\` $5 {}');
  });

  it('agrees with JSON.parse for double-quoted output without single quotes', () => {
    const text = 'tab\t "q" \\ é 😀 \x01';
    const json = esc(text, 'javascript', { wrap: true, asciiOnly: true })
      .replace(/\\x([0-9a-f]{2})/g, '\\u00$1')
      .replace(/\\u\{([0-9a-f]+)\}/g, (_, digits: string) => {
        const cp = parseInt(digits, 16) - 0x10000;
        const units = [0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)];
        return units.map((unit) => `\\u${unit.toString(16)}`).join('');
      });
    expect(JSON.parse(json)).toBe(text);
  });

  it('writes non-ASCII as escapes when asked', () => {
    expect(esc('é€😀', 'javascript', { asciiOnly: true })).toBe('\\xe9\\u20ac\\u{1f600}');
  });

  it('reads every escape form', () => {
    expect(un('"\\x41\\u0042\\u{1F600}\\0\\q\\\nZ"', 'javascript')).toBe('AB😀\0qZ');
    expect(un("'it\\'s'", 'javascript')).toBe("it's");
    expect(un('`tick`', 'javascript')).toBe('tick');
  });

  it('rejects bad escapes with their position', () => {
    expect(() => un('ab\\x4', 'javascript')).toThrow(s.badEscape('\\x4', 3));
    expect(() => un('"\\u12"', 'javascript')).toThrow(s.badEscape('\\u12', 2));
    expect(() => un('\\u{110000}', 'javascript')).toThrow(s.badEscape('\\u{110000}', 1));
    expect(() => un('\\01', 'javascript')).toThrow(s.legacyOctal('\\0', 1));
    expect(() => un('end\\', 'javascript')).toThrow(s.loneBackslash);
  });
});

describe('Java', () => {
  it('uses octal for controls, never \\u000a', () => {
    expect(esc('\x01\x7f', 'java')).toBe('\\001\\177');
    expect(esc('a\nb', 'java')).toBe('a\\nb');
  });

  it('writes astral characters as two UTF-16 escapes', () => {
    expect(esc('é😀', 'java', { asciiOnly: true })).toBe('\\u00e9\\ud83d\\ude00');
  });

  it('reads unicode escapes before anything else, as javac does', () => {
    expect(un('\\u005c\\u005c', 'java')).toBe('\\');
    expect(un('\\\\u0041', 'java')).toBe('\\u0041');
    expect(un('\\uuu0041\\s\\101\\7\\477', 'java')).toBe('A A\x07\x277');
  });

  it('rejects escapes Java does not have', () => {
    expect(() => un('\\x41', 'java')).toThrow(s.badEscape('\\x', 1));
    expect(() => un('"\\v"', 'java')).toThrow(s.badEscape('\\v', 2));
  });
});

describe('C#', () => {
  it('escapes with the C# names and fixed-width codes', () => {
    expect(esc('\0\x07\v\x01', 'csharp')).toBe('\\0\\a\\v\\u0001');
    expect(esc('😀', 'csharp', { asciiOnly: true })).toBe('\\U0001f600');
  });

  it('reads variable-width \\x and verbatim strings', () => {
    expect(un('\\x41\\x4142\\e', 'csharp')).toBe('A\u4142\x1b');
    expect(un('@"C:\\path ""quoted"""', 'csharp')).toBe('C:\\path "quoted"');
    expect(() => un('@"a"b"', 'csharp')).toThrow(s.loneQuote(4));
    expect(() => un('\\q', 'csharp')).toThrow(s.badEscape('\\q', 1));
  });
});

describe('Python', () => {
  it('escapes like repr does', () => {
    expect(esc("it's\x07\x00", 'python')).toBe("it\\'s\\a\\x00");
    expect(esc('é€😀', 'python', { asciiOnly: true })).toBe('\\xe9\\u20ac\\U0001f600');
  });

  it('reads octal, keeps unknown escapes and refuses names', () => {
    expect(un("'\\101\\0\\q'", 'python')).toBe('A\0\\q');
    expect(un('\\U0001F600', 'python')).toBe('😀');
    expect(() => un('a\\N{BULLET}', 'python')).toThrow(s.namedEscape(2));
  });
});

describe('SQL', () => {
  it('doubles single quotes', () => {
    expect(esc("O'Reilly", 'sql')).toBe("O''Reilly");
    expect(esc("O'Reilly", 'sql', { wrap: true })).toBe("'O''Reilly'");
    expect(esc('back\\slash', 'sql')).toBe('back\\slash');
    expect(un("'O''Reilly'", 'sql')).toBe("O'Reilly");
    expect(() => un("it's", 'sql')).toThrow(s.loneQuote(3));
  });

  it('escapes for MySQL as mysql_real_escape_string does', () => {
    expect(esc('O\'Reilly "x"\n\\\x00\x1a', 'mysql')).toBe('O\\\'Reilly \\"x\\"\\n\\\\\\0\\Z');
    expect(un("'50\\% off\\_ \\q'", 'mysql')).toBe('50\\% off\\_ q');
    expect(un('"say ""hi"""', 'mysql')).toBe('say "hi"');
  });
});

describe('CSV', () => {
  it('quotes only when needed', () => {
    expect(esc('plain', 'csv')).toBe('plain');
    expect(esc('a,b', 'csv')).toBe('"a,b"');
    expect(esc('a;b', 'csv')).toBe('a;b');
    expect(esc('a;b', 'csv', { delimiter: 'semicolon' })).toBe('"a;b"');
    expect(esc('say "hi"', 'csv')).toBe('"say ""hi"""');
    expect(esc('', 'csv', { wrap: true })).toBe('""');
  });

  it('reads a quoted field and rejects a broken one', () => {
    expect(un('"a ""b"" c"', 'csv')).toBe('a "b" c');
    expect(un('bare', 'csv')).toBe('bare');
    expect(() => un('"open', 'csv')).toThrow(s.unclosedQuote('"'));
    expect(() => un('"a"b"', 'csv')).toThrow(s.loneQuote(3));
  });
});

describe('shell', () => {
  it('quotes as Python shlex.quote does', () => {
    expect(esc('', 'shell')).toBe("''");
    expect(esc('file-1.txt', 'shell')).toBe('file-1.txt');
    expect(esc('a b', 'shell')).toBe("'a b'");
    expect(esc("it's", 'shell')).toBe(`'it'"'"'s'`);
    expect(esc('file.txt', 'shell', { wrap: true })).toBe("'file.txt'");
    expect(esc('$HOME', 'shell')).toBe("'$HOME'");
  });

  it('splits a command line into words without expanding anything', () => {
    expect(shellWords(`cp "my file" 'it'\\''s' a\\ b $HOME`)).toEqual([
      'cp',
      'my file',
      "it's",
      'a b',
      '$HOME',
    ]);
    expect(shellWords('"a\\"b\\$c\\d"')).toEqual(['a"b$c\\d']);
    expect(shellWords("''")).toEqual(['']);
    expect(shellWords('   ')).toEqual([]);
  });

  it('reports several words with a notice', () => {
    const result = unescapeString('git commit -m "first draft"', 'shell');
    expect(result.output).toBe('git\ncommit\n-m\nfirst draft');
    expect(result.notice?.text).toBe(s.words(4));
  });

  it('rejects an unclosed quote', () => {
    expect(() => un("'open", 'shell')).toThrow(s.unclosedQuote("'"));
    expect(() => un('"open', 'shell')).toThrow(s.unclosedQuote('"'));
    expect(() => un('end\\', 'shell')).toThrow(s.loneBackslash);
  });
});

describe('regular expression', () => {
  it('escapes the syntax characters', () => {
    expect(esc('$4.99 (USD)?', 'regex')).toBe('\\$4\\.99 \\(USD\\)\\?');
    expect(new RegExp(esc('a.b*c[d]/e', 'regex'), 'u').test('a.b*c[d]/e')).toBe(true);
  });

  it('reads literal escapes and refuses classes', () => {
    expect(un('\\$4\\.99\\n\\x41\\u{1F600}', 'regex')).toBe('$4.99\nA😀');
    expect(() => un('\\d+', 'regex')).toThrow(s.notLiteral('\\d', 1));
    expect(() => un('a\\1', 'regex')).toThrow(s.notLiteral('\\1', 2));
    expect(() => un('\\q', 'regex')).toThrow(s.badEscape('\\q', 1));
  });
});

describe('transform', () => {
  it('follows the direction', () => {
    expect(transform('a"b', base).output).toBe('a\\"b');
    expect(transform('a\\"b', { ...base, direction: 'unescape' }).output).toBe('a"b');
  });

  it('treats __proto__ and friends as plain text', () => {
    for (const language of LANGUAGES) {
      expect(un(esc('__proto__ constructor', language), language)).toBe('__proto__ constructor');
    }
  });
});

describe('review probes', () => {
  it('reads back SQL text that itself starts and ends with a quote', () => {
    // Escaped without outer quotes, 'quoted' becomes ''quoted'': not a quoted literal.
    expect(esc("'quoted'", 'sql')).toBe("''quoted''");
    expect(un("''quoted''", 'sql')).toBe("'quoted'");
    expect(un("'O''Brien'", 'sql')).toBe("O'Brien");
    expect(un("O''Brien", 'sql')).toBe("O'Brien");
    expect(() => un("'it's'", 'sql')).toThrow(s.loneQuote(4));
  });

  it('agrees with known answers for each language', () => {
    expect(esc('a b', 'javascript')).toBe('a\\u2028b');
    expect(esc('é😀', 'python', { asciiOnly: true })).toBe('\\xe9\\U0001f600');
    expect(esc('é😀', 'csharp', { asciiOnly: true })).toBe('\\u00e9\\U0001f600');
    expect(esc('é😀', 'java', { asciiOnly: true })).toBe('\\u00e9\\ud83d\\ude00');
    expect(esc('é😀', 'javascript', { asciiOnly: true })).toBe('\\xe9\\u{1f600}');
    expect(un("'\\x41\\101\\u0042'", 'python')).toBe('AAB');
    expect(un('"\\x41BC"', 'csharp')).toBe('䆼');
    expect(un("'O\\'Brien'", 'mysql')).toBe("O'Brien");
    expect(esc('a b', 'shell')).toBe("'a b'");
    expect(un("'it'\"'\"'s'", 'shell')).toBe("it's");
    expect(esc('a.b*c', 'regex')).toBe('a\\.b\\*c');
  });
});
