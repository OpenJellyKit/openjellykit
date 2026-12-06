import { describe, expect, it } from 'vitest';
import { removeDiacritics } from './logic';

const ALL = { plainLetters: true, vowelMarks: true };
const strip = (text: string, options = ALL) => removeDiacritics(text, options).output;

describe('removeDiacritics', () => {
  it('removes accents from precomposed letters', () => {
    expect(strip('Crème brûlée à São Paulo')).toBe('Creme brulee a Sao Paulo');
    expect(strip('naïve résumé coöperate jalapeño açaí')).toBe(
      'naive resume cooperate jalapeno acai',
    );
    expect(strip('ÀÁÂÃÄÅ àáâãäå ÇÈÉÊË')).toBe('AAAAAA aaaaaa CEEEE');
  });

  it('removes accents written as separate combining marks', () => {
    expect(strip('e\u0301te\u0301')).toBe('ete');
    expect(strip('a\u0300\u0323')).toBe('a');
  });

  it('handles Vietnamese letters with stacked marks', () => {
    expect(strip('Đà Nẵng, Việt Nam, Hồ Chí Minh')).toBe('Da Nang, Viet Nam, Ho Chi Minh');
  });

  it('handles Central European letters', () => {
    expect(strip('Łódź, Kraków, Žluťoučký kůň, Ångström, Øresund')).toBe(
      'Lodz, Krakow, Zlutoucky kun, Angstrom, Oresund',
    );
  });

  it('spells out ligatures and special letters, minding case', () => {
    expect(strip('Straße, Ærøskøbing, Œuvre, Þór, ÆSIR')).toBe(
      'Strasse, Aeroskobing, Oeuvre, Thor, AESIR',
    );
  });

  it('leaves letters without a decomposition alone when asked', () => {
    const result = removeDiacritics('Øresund Straße é', { plainLetters: false, vowelMarks: true });
    expect(result.output).toBe('Øresund Straße e');
    expect(result.letters).toBe(0);
    expect(result.marks).toBe(1);
  });

  it('strips accents from Greek and Cyrillic letters', () => {
    expect(strip('Ελλάδα, Αθήνα, ϊ')).toBe('Ελλαδα, Αθηνα, ι');
    expect(strip('ёлка, й')).toBe('елка, и');
  });

  it('removes Hebrew points and Arabic vowel signs only when asked', () => {
    const hebrew = 'שָׁלוֹם';
    const arabic = 'مَرْحَبًا';
    expect(strip(hebrew)).toBe('שלום');
    expect(strip(arabic)).toBe('مرحبا');
    const kept = { plainLetters: true, vowelMarks: false };
    expect(strip(hebrew, kept)).toBe(hebrew);
    expect(strip(arabic, kept)).toBe(arabic);
  });

  it('keeps marks that are part of letters in other scripts', () => {
    const hindi = 'नमस्ते दुनिया';
    const thai = 'สวัสดี';
    expect(strip(hindi)).toBe(hindi);
    expect(strip(thai)).toBe(thai);
  });

  it('keeps keycap and other enclosed emoji whole', () => {
    const text = '1️⃣ #️⃣ A⃝ \u{1f6ad}⃠';
    expect(removeDiacritics(text, ALL)).toEqual({ output: text, marks: 0, letters: 0 });
    expect(strip('é 2️⃣')).toBe('e 2️⃣');
  });

  it('keeps hamza and madda, which are part of Arabic letters, not vowel signs', () => {
    expect(strip('أحمد مسؤول قائد آمن إسلام')).toBe('أحمد مسؤول قائد آمن إسلام');
    expect(strip('أَحْمَد')).toBe('أحمد');
  });

  it('does not otherwise renormalise text', () => {
    // Hangul syllables, a CJK compatibility ideograph and the Kelvin sign all change under NFC.
    const text = '한국어 \uf900 \u212a 😀 👍🏽 日本語';
    expect(strip(text)).toBe(text);
    expect(removeDiacritics(text, ALL)).toEqual({ output: text, marks: 0, letters: 0 });
  });

  it('counts what it removed', () => {
    expect(removeDiacritics('éèê ß', ALL)).toEqual({ output: 'eee ss', marks: 3, letters: 1 });
  });

  it('handles empty, ASCII-only and mark-only input', () => {
    expect(strip('')).toBe('');
    expect(strip('Plain ASCII, nothing to do.\n')).toBe('Plain ASCII, nothing to do.\n');
    expect(strip('\u0301\u0301x')).toBe('x');
  });

  it('keeps line breaks and spacing', () => {
    expect(strip('  é\n\tà  \r\n')).toBe('  e\n\ta  \r\n');
  });

  it('is fast on large input', () => {
    const big = 'Crème brûlée à São Paulo. '.repeat(40_000);
    const started = performance.now();
    const output = strip(big);
    expect(output.startsWith('Creme brulee a Sao Paulo. ')).toBe(true);
    expect(output.length).toBe(big.length);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
