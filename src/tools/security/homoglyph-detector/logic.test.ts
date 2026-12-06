import { domainToASCII, domainToUnicode as nodeToUnicode } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONFUSABLES } from './confusables';
import { analyse, codePointLabel, findHost, inspect, MAX_ROWS, scriptOf } from './logic';
import { decodePunycodeLabel, domainToAscii, domainToUnicode } from './punycode';
import { s } from './strings';

const kinds = (text: string) => analyse(text).findings.map((f) => [f.char, f.kind, f.target]);

describe('the confusables table', () => {
  it('maps only non-ASCII characters to ASCII letters, digits or punctuation', () => {
    for (const [cp, target] of CONFUSABLES) {
      expect(cp, codePointLabel(cp)).toBeGreaterThan(0x7f);
      expect(target).toMatch(/^[A-Za-z0-9!]$/);
    }
  });

  it('has no character that NFKC already turns into its target', () => {
    for (const [cp, target] of CONFUSABLES) {
      expect(String.fromCodePoint(cp).normalize('NFKC'), codePointLabel(cp)).not.toBe(target);
    }
  });
});

describe('scriptOf', () => {
  it('names scripts', () => {
    expect(scriptOf('a')).toBe('latin');
    expect(scriptOf('é')).toBe('latin');
    expect(scriptOf('а')).toBe('cyrillic');
    expect(scriptOf('ο')).toBe('greek');
    expect(scriptOf('中')).toBe('han');
    expect(scriptOf('か')).toBe('hiragana');
    expect(scriptOf('한')).toBe('hangul');
    expect(scriptOf('ꓮ')).toBe('lisu');
    expect(scriptOf('𐌰')).toBe('other'); // Gothic is not in the list
  });
});

describe('analyse', () => {
  it('finds a Cyrillic letter hidden in a Latin word', () => {
    const result = analyse('Log in to pаypal now');
    expect(kinds('Log in to pаypal now')).toEqual([['а', 'lookalike', 'a']]);
    expect(result.findings[0]?.position).toBe(12);
    expect(result.mixedWords).toEqual([{ word: 'pаypal', scripts: ['latin', 'cyrillic'] }]);
    expect(result.skeleton).toBe('Log in to paypal now');
  });

  it('marks the odd Latin letter in a Cyrillic word', () => {
    expect(kinds('привеt мир')).toEqual([['t', 'foreign', undefined]]);
  });

  it('finds a word spelt entirely with lookalikes when Latin text is around it', () => {
    expect(kinds('visit аррӏе support').map((k) => k[1])).toEqual(Array(5).fill('wholeScript'));
    expect(analyse('visit аррӏе support').skeleton).toBe('visit apple support');
  });

  it('leaves genuine Russian, Greek and Japanese text alone', () => {
    expect(analyse('Это обычный русский текст.').findings).toEqual([]);
    expect(analyse('Καλημέρα κόσμε').findings).toEqual([]);
    expect(analyse('東京タワーへようこそ Tokyo').findings).toEqual([]);
    expect(analyse('한국어 Korean 漢字').mixedWords).toEqual([]);
  });

  it('finds hidden characters and direction controls', () => {
    expect(kinds('pass​word')).toEqual([['​', 'invisible', undefined]]);
    expect(analyse('pass​word').mixedWords).toEqual([]);
    expect(kinds('a‮b')).toEqual([['‮', 'bidi', undefined]]);
    expect(kinds('ㅤ')).toEqual([['ㅤ', 'invisible', undefined]]);
    expect(analyse('x﻿y').skeleton).toBe('xy');
  });

  it('does not flag the joiners and tags inside emoji', () => {
    expect(analyse('👨‍👩‍👧 family').findings).toEqual([]);
    expect(analyse('🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}').findings).toEqual(
      [],
    );
    // A tag character on its own is hidden text.
    expect(kinds('a\u{E0041}b').map((k) => k[1])).toEqual(['invisible']);
  });

  it('finds styled and fullwidth letters through normalisation', () => {
    expect(kinds('ｐａｙ')).toEqual([
      ['ｐ', 'compat', 'p'],
      ['ａ', 'compat', 'a'],
      ['ｙ', 'compat', 'y'],
    ]);
    expect(analyse('𝐩𝐚𝐲𝐩𝐚𝐥').skeleton).toBe('paypal');
    expect(analyse('café ²').findings).toEqual([]); // Latin-1 characters are ordinary
  });

  it('reports unusual spaces', () => {
    expect(kinds('a b c')).toEqual([
      [' ', 'space', undefined],
      [' ', 'space', undefined],
    ]);
  });

  it('flags Latin letters that pass for other letters', () => {
    expect(kinds('goɡle')).toEqual([['ɡ', 'lookalike', 'g']]);
  });

  it('counts astral characters as one position', () => {
    const result = analyse('😀😀pаy');
    expect(result.findings[0]?.position).toBe(4);
    expect(result.length).toBe(5);
  });

  it('refuses empty input', () => {
    expect(() => analyse('')).toThrow(s.empty);
    expect(() => analyse(' \n\t')).toThrow(s.empty);
  });

  it('copes with hostile input', () => {
    expect(analyse('__proto__ constructor').findings).toEqual([]);
    const big = 'pаypal '.repeat(40_000);
    const started = performance.now();
    const result = analyse(big);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.findings).toHaveLength(40_000);
  });
});

describe('domains', () => {
  it('finds the host in a link', () => {
    expect(findHost('https://user@аррӏе.com:8443/login?x=1')).toBe('аррӏе.com');
    expect(findHost('example.org')).toBe('example.org');
    expect(findHost('two words.com')).toBeNull();
    expect(findHost('nodot')).toBeNull();
    expect(findHost('a..b')).toBeNull();
  });

  it('decodes Punycode the same as Node', () => {
    for (const domain of [
      'xn--80ak6aa92e.com',
      'xn--mnchen-3ya.de',
      'xn--fsqu00a.xn--3lr804guic',
      'xn--ls8h.la',
      'xn--bcher-kva.example',
    ]) {
      expect(domainToUnicode(domain)).toBe(nodeToUnicode(domain));
    }
    expect(decodePunycodeLabel('!!')).toBeNull();
    expect(decodePunycodeLabel('99999999999')).toBeNull();
    expect(domainToUnicode('xn--zz')).toBeNull();
  });

  it('treats an xn-- label longer than DNS allows as invalid, without overflowing', () => {
    // A label is at most 63 characters; a huge one once overflowed the call stack.
    expect(decodePunycodeLabel('a'.repeat(60))).toBeNull();
    const result = analyse(`xn--${'a'.repeat(250_000)}.com`);
    expect(result.domain?.ascii).toBeNull();
    expect(() => inspect(`xn--${'a'.repeat(250_000)}.com`)).not.toThrow();
  });

  it('shows a decoded domain literally, even beside a $ sign', () => {
    // String.replace reads "$&" in a replacement string as "the match".
    expect(analyse('$&.xn--80ak6aa92e.com').text).toBe('$&.аррӏе.com');
  });

  it('encodes to Punycode the same as Node', () => {
    for (const domain of ['аррӏе.com', 'münchen.de', 'example.com']) {
      expect(domainToAscii(domain)).toBe(domainToASCII(domain));
    }
  });

  it('shows what a spoofed domain imitates', () => {
    const result = analyse('https://аррӏе.com/');
    expect(result.domain).toEqual({
      input: 'аррӏе.com',
      unicode: 'аррӏе.com',
      ascii: 'xn--80ak6aa92e.com',
      imitates: 'apple.com',
    });
  });

  it('reads an xn-- domain as the text it displays', () => {
    const result = analyse('xn--80ak6aa92e.com');
    expect(result.text).toBe('аррӏе.com');
    expect(result.domain?.imitates).toBe('apple.com');
    expect(result.findings).toHaveLength(5);
  });

  it('does not accuse a genuine international domain', () => {
    const result = analyse('münchen.de');
    expect(result.findings).toEqual([]);
    expect(result.domain?.imitates).toBeNull();
    expect(result.domain?.ascii).toBe('xn--mnchen-3ya.de');
  });
});

describe('inspect', () => {
  it('summarises the sample with the worst finding first', () => {
    const readout = inspect(s.sample);
    expect(readout.summary).toEqual({ tone: 'danger', text: s.summaryLookalikes(5) });
    const titles = readout.sections.map((section) => ('title' in section ? section.title : null));
    expect(titles).toContain(s.findings);
    expect(titles).toContain(s.readsAs);
  });

  it('gives each summary', () => {
    expect(inspect('plain text').summary).toEqual({ tone: 'ok', text: s.summaryClean });
    expect(inspect('pass​word').summary).toEqual({ tone: 'warn', text: s.summaryHidden(1) });
    expect(inspect('привеt').summary).toEqual({ tone: 'warn', text: s.summaryMixed(1) });
    expect(inspect('ｐａｙ').summary).toEqual({ tone: 'info', text: s.summaryCompat(3) });
    expect(inspect('a b').summary).toEqual({ tone: 'info', text: s.summarySpaces(1) });
  });

  it('marks hidden characters visibly in the highlighted text', () => {
    const readout = inspect('pass​word');
    const marked = readout.sections.find((section) => section.kind === 'segments');
    expect(marked?.kind === 'segments' && marked.segments).toEqual([
      { text: 'pass' },
      { text: s.hiddenMarker('U+200B'), tone: 'hit' },
      { text: 'word' },
    ]);
  });

  it('shows the domain section with the Punycode form', () => {
    const readout = inspect('аррӏе.com');
    const domain = readout.sections.find((x) => x.kind === 'rows' && x.title === s.domain);
    expect(domain?.kind === 'rows' && domain.rows.map((r) => r.value)).toEqual([
      'аррӏе.com',
      'xn--80ak6aa92e.com',
      'apple.com',
    ]);
  });

  it('caps the findings table', () => {
    const readout = inspect('​'.repeat(MAX_ROWS + 5));
    const table = readout.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_ROWS);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'neutral',
      text: s.moreFindings(MAX_ROWS, MAX_ROWS + 5),
    });
  });
});
