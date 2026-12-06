// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { domResolver } from './dom';
import {
  convert,
  decodeEntities,
  encodeEntities,
  ENTITY_NAMES,
  numericToText,
  type NamedResolver,
} from './logic';
import type { Options } from './options';

const base: Options = {
  direction: 'encode',
  mode: 'minimal',
  base: 'decimal',
  quotes: true,
  keepMarkup: false,
};
const enc = (text: string, extra: Partial<Options> = {}) =>
  encodeEntities(text, { ...base, ...extra }).output;
const dec = (text: string, keepMarkup = false) =>
  decodeEntities(text, { keepMarkup }, domResolver).output;

/** The independent answer: how the HTML parser itself reads the text as body content. */
function parserReads(text: string): string {
  const doc = new DOMParser().parseFromString('', 'text/html');
  const textarea = doc.createElement('textarea');
  textarea.innerHTML = text;
  return textarea.value;
}

describe('encoding', () => {
  it('escapes markup and quotes in every mode', () => {
    for (const mode of ['minimal', 'named', 'numeric'] as const) {
      expect(enc(`<a title="x">Tom & Jerry's</a>`, { mode })).toBe(
        '&lt;a title=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;',
      );
    }
  });

  it('leaves quotes alone when asked', () => {
    expect(enc(`"it's" <b>`, { quotes: false })).toBe(`"it's" &lt;b&gt;`);
  });

  it('keeps non-ASCII as typed in markup-only mode', () => {
    expect(enc('Café 😀 € ', { mode: 'minimal' })).toBe('Café 😀 € ');
  });

  it('uses names where HTML has them and numbers otherwise', () => {
    expect(enc('Café — €5 © ∞ 😀 ж', { mode: 'named' })).toBe(
      'Caf&eacute; &mdash; &euro;5 &copy; &infin; &#128512; &#1078;',
    );
    expect(enc(' ', { mode: 'named' })).toBe('&nbsp;');
  });

  it('writes every non-ASCII character as a number, by code point not UTF-16 unit', () => {
    expect(enc('é😀', { mode: 'numeric' })).toBe('&#233;&#128512;');
    expect(enc("é😀'", { mode: 'numeric', base: 'hex' })).toBe('&#xE9;&#x1F600;&#x27;');
  });

  it('counts what it encoded and reports lone surrogates instead of corrupting them', () => {
    expect(encodeEntities('a<b>é', { mode: 'numeric', base: 'decimal', quotes: true })).toEqual({
      output: 'a&lt;b&gt;&#233;',
      encoded: 3,
      loneSurrogates: 0,
    });
    const broken = encodeEntities('x\ud800y', { mode: 'numeric', base: 'decimal', quotes: true });
    expect(broken).toEqual({ output: 'x\ud800y', encoded: 0, loneSurrogates: 1 });
  });

  it('encodes empty text to nothing and plain ASCII to itself', () => {
    expect(enc('', { mode: 'numeric' })).toBe('');
    expect(enc('plain text 123', { mode: 'named' })).toBe('plain text 123');
  });

  it('handles a megabyte of text quickly', () => {
    const text = 'Crème brûlée & <tea> '.repeat(50_000);
    const started = performance.now();
    const out = enc(text, { mode: 'named' });
    expect(performance.now() - started).toBeLessThan(2000);
    expect(out.startsWith('Cr&egrave;me br&ucirc;l&eacute;e &amp; &lt;tea&gt; ')).toBe(true);
  });
});

describe('the name table', () => {
  it('holds the 248 HTML 4 names beyond the four markup ones, each unique', () => {
    expect(ENTITY_NAMES.size).toBe(248);
    expect(new Set(ENTITY_NAMES.values()).size).toBe(248);
  });

  it('agrees with the HTML parser for every name', () => {
    for (const [codePoint, name] of ENTITY_NAMES) {
      expect(parserReads(`&${name};`), name).toBe(String.fromCodePoint(codePoint));
    }
  });
});

describe('decoding', () => {
  it('decodes named, decimal and hex references', () => {
    expect(dec('Fish &amp; chips &ndash; &pound;9 &#8226; &#x1F600; &#X1f600;')).toBe(
      'Fish & chips – £9 • 😀 😀',
    );
  });

  it('knows HTML5 names beyond the encoding table', () => {
    expect(dec('&check; &rightarrow; &NotEqualTilde; &bigstar;')).toBe('✓ → ≂̸ ★');
  });

  it('follows the parser for legacy and malformed references', () => {
    const cases = [
      '&amp &copy2026 &notit; &notin; &ampfoo; &unknown; & alone; &#; &#x; &#xZZ;',
      '&#0; &#128; &#x81; &#150; &#xD800; &#1114112; &#99999999999999999999; &#00000065;',
      'a&#65b &#x41g &lt3 &LT; &AMP',
    ];
    for (const text of cases) expect(dec(text)).toBe(parserReads(text));
  });

  it('matches the parser on random mixtures', () => {
    const pieces = [
      '&amp;',
      '&amp',
      '&#38;',
      '&#x26',
      '&nbsp',
      '&hellip;',
      'x',
      ';',
      '&',
      '#',
      '😀',
      ' ',
      '\n',
      'é',
      '&eacute',
      'é&;',
    ];
    let seed = 7;
    for (let round = 0; round < 300; round += 1) {
      let text = '';
      for (let i = 0; i < 12; i += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        text += pieces[seed % pieces.length];
      }
      expect(dec(text), text).toBe(parserReads(text));
    }
  });

  it('maps &#128; to &#159; through Windows-1252 as browsers do', () => {
    expect(numericToText(0x80)).toBe('€');
    expect(numericToText(0x93)).toBe('“');
    expect(numericToText(0x81)).toBe('\u0081');
    expect(numericToText(0)).toBe('�');
    expect(numericToText(0x110000)).toBe('�');
    for (let code = 0x80; code <= 0x9f; code += 1) {
      expect(numericToText(code)).toBe(parserReads(`&#${code};`));
    }
  });

  it('keeps markup escapes when asked', () => {
    expect(dec('&lt;p&gt;Caf&eacute; &amp; bar &quot;q&quot; &#39; &#60; &ltx', true)).toBe(
      '&lt;p&gt;Café &amp; bar &quot;q&quot; &#39; &#60; &ltx',
    );
  });

  it('leaves text without references, and empty text, untouched', () => {
    expect(dec('')).toBe('');
    expect(dec('a & b; c\r\nd')).toBe('a & b; c\r\nd');
  });

  it('counts decoded references only', () => {
    expect(decodeEntities('&amp; &bogus; &#65;', { keepMarkup: false }, domResolver).decoded).toBe(
      2,
    );
  });

  it('asks the resolver once per distinct name', () => {
    const seen: string[][] = [];
    const resolver: NamedResolver = (tokens) => {
      seen.push([...tokens]);
      return tokens.map(() => '*');
    };
    expect(decodeEntities('&a; &b; &a; &#65;', { keepMarkup: false }, resolver).output).toBe(
      '* * * A',
    );
    expect(seen).toEqual([['&a;', '&b;']]);
  });

  it('decodes a large document quickly', () => {
    const text = 'Caf&eacute; &amp; &#8364;5 &lt;b&gt; '.repeat(40_000);
    const started = performance.now();
    const out = dec(text);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(out.startsWith('Café & €5 <b> ')).toBe(true);
  });

  it('says so when the browser cannot parse HTML', () => {
    const original = globalThis.DOMParser;
    // @ts-expect-error simulating an environment without DOMParser
    delete globalThis.DOMParser;
    try {
      expect(() => dec('&eacute;')).toThrow(ToolError);
      expect(() => dec('&eacute;')).toThrow('This browser cannot decode named entities here.');
      expect(dec('&#233;')).toBe('é');
    } finally {
      globalThis.DOMParser = original;
    }
  });
});

describe('round trips', () => {
  it('decodes what it encodes, in every mode and base', () => {
    const text = `Ünïcödé "quotes" 'single' <tag> & 😀 日本語   — ✓ ж\n\ttab`;
    for (const mode of ['minimal', 'named', 'numeric'] as const) {
      for (const numbers of ['decimal', 'hex'] as const) {
        const encoded = enc(text, { mode, base: numbers });
        expect(dec(encoded)).toBe(text);
        if (mode !== 'minimal') expect(/^[\x00-\x7f]*$/.test(encoded)).toBe(true);
      }
    }
  });

  it('converts in the chosen direction', () => {
    expect(convert('é', { ...base, mode: 'numeric' }, domResolver)).toEqual({
      output: '&#233;',
      counted: 1,
      loneSurrogates: 0,
    });
    expect(convert('&#233;', { ...base, direction: 'decode' }, domResolver)).toEqual({
      output: 'é',
      counted: 1,
      loneSurrogates: 0,
    });
  });
});
