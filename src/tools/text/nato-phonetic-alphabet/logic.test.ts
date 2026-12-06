import { describe, expect, it } from 'vitest';
import { decodeNato, encodeNato, translate } from './logic';
import type { Options } from './options';

const encode: Options = { direction: 'encode', digits: 'plain', wordCase: 'title' };
const decode: Options = { ...encode, direction: 'decode' };

describe('text to code words', () => {
  it('matches known answers', () => {
    expect(translate('SOS', encode).output).toBe('Sierra Oscar Sierra');
    expect(translate('hello world', encode).output).toBe(
      'Hotel Echo Lima Lima Oscar / Whiskey Oscar Romeo Lima Delta',
    );
    expect(encodeNato('abcdefghijklmnopqrstuvwxyz').output).toBe(
      'Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu',
    );
  });

  it('spells digits plainly or the radio way', () => {
    expect(encodeNato('0123456789').output).toBe(
      'Zero One Two Three Four Five Six Seven Eight Nine',
    );
    expect(encodeNato('0123456789', 'radio').output).toBe(
      'Zero One Two Tree Fower Fife Six Seven Eight Niner',
    );
  });

  it('sets the case of code words', () => {
    expect(encodeNato('ab', 'plain', 'upper').output).toBe('ALFA BRAVO');
    expect(encodeNato('ab', 'plain', 'lower').output).toBe('alfa bravo');
    expect(encodeNato('x', 'plain', 'upper').output).toBe('X-RAY');
  });

  it('keeps punctuation and line breaks, collapsing spaces', () => {
    expect(encodeNato('QX7-4BZ').output).toBe('Quebec X-ray Seven - Four Bravo Zulu');
    expect(encodeNato('  a   b \n\nc\r\nd').output).toBe('Alfa / Bravo\n\nCharlie\nDelta');
  });

  it('spells accented letters as their plain letter and says so', () => {
    const result = translate('Müller é', encode);
    expect(result.output).toBe('Mike Uniform Lima Lima Echo Romeo / Echo');
    expect(result.notice).toEqual({
      tone: 'info',
      text: '2 accented letters spelled as the plain letter: “ü” “é”',
    });
    // Decomposed input is treated the same.
    expect(encodeNato('ü').output).toBe('Uniform');
  });

  it('keeps characters with no code word, and lists them', () => {
    const result = translate('Ωμ ß 👍🏽!', encode);
    expect(result.output).toBe('Ω μ / ß / 👍🏽 !');
    expect(result.notice?.tone).toBe('warn');
    expect(result.notice?.text).toBe('3 characters with no code word kept as written: “Ω” “μ” “ß”');
  });

  it('handles empty and blank input', () => {
    expect(translate('', encode).output).toBe('');
    expect(translate('   ', encode).output).toBe('');
  });
});

describe('code words to text', () => {
  it('reads code words back, whatever their case', () => {
    expect(translate('Sierra Oscar Sierra', decode).output).toBe('SOS');
    expect(
      translate('HOTEL echo lima LIMA oscar / whiskey Oscar romeo lima delta', decode).output,
    ).toBe('HELLO WORLD');
  });

  it('accepts common variant spellings and digit words', () => {
    expect(decodeNato('Alpha Juliet Xray X-ray Whisky').output).toBe('AJXXW');
    expect(decodeNato('Tree Fower Fife Niner Nine Zero').output).toBe('345990');
    expect(decodeNato('Nadazero Unaone Bissotwo').output).toBe('012');
  });

  it('passes digits and punctuation through and ignores trailing commas', () => {
    expect(decodeNato('Quebec X-ray Seven - Four Bravo Zulu').output).toBe('QX7-4BZ');
    expect(decodeNato('Alfa, Bravo. 42').output).toBe('AB42');
  });

  it('keeps line breaks', () => {
    expect(decodeNato('Alfa / Bravo\n\nCharlie\r\nDelta').output).toBe('A B\n\nC\nD');
  });

  it('marks words it does not know', () => {
    const result = translate('Alfa Banana Bravo __proto__ constructor', decode);
    expect(result.output).toBe('A�B��');
    expect(result.notice).toEqual({
      tone: 'warn',
      text: '3 words not recognised, shown as �: “Banana” “__proto__” “constructor”',
    });
  });

  it('round-trips letters and digits', () => {
    const text = 'FLIGHT BA 2490\nGATE 12C';
    for (const digits of ['plain', 'radio'] as const) {
      for (const wordCase of ['title', 'upper', 'lower'] as const) {
        expect(decodeNato(encodeNato(text, digits, wordCase).output).output).toBe(text);
      }
    }
  });

  it('copes with very large input', () => {
    const big = 'The quick brown fox 123.\n'.repeat(20_000);
    const start = performance.now();
    const spelled = encodeNato(big).output;
    expect(decodeNato(spelled).output).toBe(big.toUpperCase());
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
