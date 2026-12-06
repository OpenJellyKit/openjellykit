import { describe, expect, it } from 'vitest';
import { convertQuotes } from './logic';
import type { Options } from './options';

const STRAIGHTEN: Options = { direction: 'straighten', quotes: true, dashes: true, ellipses: true };
const CURL: Options = { ...STRAIGHTEN, direction: 'curl' };

const straight = (text: string, options: Partial<Options> = {}) =>
  convertQuotes(text, { ...STRAIGHTEN, ...options });
const curly = (text: string, options: Partial<Options> = {}) =>
  convertQuotes(text, { ...CURL, ...options });

describe('curly to straight', () => {
  it('replaces quotes, apostrophes, dashes and ellipses', () => {
    expect(straight('“It’s ‘ok’—really…”')).toEqual({
      output: `"It's 'ok'--really..."`,
      changed: 7,
    });
  });

  it('handles low and reversed quotes, primes and every dash', () => {
    expect(straight('„ja“ ‚ja‘ ‛ ‟ 6′2″').output).toBe(`"ja" 'ja' ' " 6'2"`);
    expect(straight('a‐b‑c‒d–e−f—g―h').output).toBe('a-b-c-d-e-f--g--h');
  });

  it('respects each option', () => {
    const text = '’—…';
    expect(straight(text, { quotes: false }).output).toBe('’--...');
    expect(straight(text, { dashes: false }).output).toBe("'—...");
    expect(straight(text, { ellipses: false }).output).toBe("'--…");
  });

  it('leaves other text, Unicode and emoji alone', () => {
    expect(straight('«Bonjour» 日本 👩‍👩‍👧 café')).toEqual({
      output: '«Bonjour» 日本 👩‍👩‍👧 café',
      changed: 0,
    });
    expect(straight('')).toEqual({ output: '', changed: 0 });
  });

  it('copes with a large text', () => {
    const text = '“quote” '.repeat(200_000);
    const result = straight(text);
    expect(result.changed).toBe(400_000);
    expect(result.output.startsWith('"quote" "quote"')).toBe(true);
  });
});

describe('straight to curly', () => {
  it('opens and closes double quotes by context', () => {
    expect(curly('"Hi," she said. ("Yes.")').output).toBe('“Hi,” she said. (“Yes.”)');
  });

  it('tells apostrophes from single quotes', () => {
    expect(curly("'Don't,' he said.").output).toBe('‘Don’t,’ he said.');
    expect(curly("the '90s and rock 'n' roll, 'tis true").output).toBe(
      'the ’90s and rock ’n’ roll, ’tis true',
    );
    expect(curly("'twelve' and 'nice'").output).toBe('‘twelve’ and ‘nice’');
  });

  it('turns double hyphens, spaced hyphens and three dots into dashes and an ellipsis', () => {
    expect(curly('wait--no---well - maybe...')).toEqual({
      output: 'wait—no—well – maybe…',
      changed: 2 + 3 + 1 + 3,
    });
    expect(curly('well-known 1-5').output).toBe('well-known 1-5');
  });

  it('respects each option', () => {
    expect(curly(`"a"--...`, { quotes: false }).output).toBe('"a"—…');
    expect(curly(`"a"--...`, { dashes: false }).output).toBe('“a”--…');
    expect(curly(`"a"--...`, { ellipses: false }).output).toBe('“a”—...');
  });

  it('curls around non-Latin letters and emoji', () => {
    expect(curly(`"Привет" 'ça' "👋"`).output).toBe('“Привет” ‘ça’ “👋”');
  });

  it('round-trips with straighten for typical prose', () => {
    const prose = '“It’s fine,” she said — ‘really’…';
    const flat = straight(prose).output;
    expect(curly(flat).output).toBe(prose);
  });
});

describe('review probes', () => {
  it('opens a single quote nested right after an opening double quote', () => {
    expect(curly(`"'Hello,' she said."`, { dashes: false, ellipses: false }).output).toBe(
      '“‘Hello,’ she said.”',
    );
  });
  it('opens a double quote nested right after an opening single quote', () => {
    expect(curly(`'"Hi" he said'`, { dashes: false, ellipses: false }).output).toBe(
      '‘“Hi” he said’',
    );
  });
  it('handles astral characters and empty text', () => {
    expect(curly(`😀"x"`).output).toBe('😀”x”');
    expect(straight('')).toEqual({ output: '', changed: 0 });
    expect(curly('')).toEqual({ output: '', changed: 0 });
  });
  it('round-trips a large text', () => {
    const big = `"It's" -- fine... `.repeat(50_000);
    expect(straight(curly(big).output).output).toBe(big);
  });
});
