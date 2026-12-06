import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  decodeMorse,
  encodeMorse,
  MAX_PLAY_SYMBOLS,
  measureMorse,
  morseTimeline,
  normaliseMorse,
  playableMorse,
  translate,
  unitSeconds,
} from './logic';
import type { Options } from './options';

const encode: Options = { direction: 'encode', letterCase: 'upper', wpm: 20, frequency: 600 };
const decode: Options = { ...encode, direction: 'decode' };

describe('text to Morse', () => {
  it('matches known answers', () => {
    expect(translate('SOS', encode).output).toBe('... --- ...');
    expect(translate('Hello World', encode).output).toBe(
      '.... . .-.. .-.. --- / .-- --- .-. .-.. -..',
    );
    expect(translate('paris', encode).output).toBe('.--. .- .-. .. ...');
    expect(translate('0123456789', encode).output).toBe(
      '----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----.',
    );
  });

  it('covers punctuation', () => {
    expect(encodeMorse('.,?\'!/()&:;=+-_"$@').output).toBe(
      '.-.-.- --..-- ..--.. .----. -.-.-- -..-. -.--. -.--.- .-... ---... -.-.-. -...- .-.-. -....- ..--.- .-..-. ...-..- .--.-.',
    );
  });

  it('collapses runs of spaces and keeps line breaks', () => {
    expect(encodeMorse('  a   b \n\nc\r\nd').output).toBe('.- / -...\n\n-.-.\n-..');
  });

  it('sends accented letters as their base letter', () => {
    expect(encodeMorse('Café naïve').output).toBe('-.-. .- ..-. . / -. .- .. ...- .');
  });

  it('leaves out characters with no code and says which', () => {
    const result = translate('Hi 👋 東京 #1', encode);
    expect(result.output).toBe('.... .. / .----');
    expect(result.notice?.tone).toBe('warn');
    expect(result.notice?.text).toBe(
      '4 characters with no Morse code were left out: 👋  東  京  #',
    );
    expect(translate('a%', encode).notice?.text).toBe(
      '1 character with no Morse code was left out: %',
    );
  });

  it('returns nothing for empty or blank input', () => {
    expect(translate('', encode)).toEqual({ output: '' });
    expect(translate('   ', encode)).toEqual({ output: '' });
  });

  it('handles a large input', () => {
    const big = 'the quick brown fox '.repeat(20_000);
    const { output } = encodeMorse(big);
    expect(output.startsWith('- .... . / --.- ..- .. -.-. -.-')).toBe(true);
    expect(decodeMorse(output).output).toBe(big.trim().toUpperCase());
  });
});

describe('Morse to text', () => {
  it('matches known answers', () => {
    expect(translate('... --- ...', decode).output).toBe('SOS');
    expect(translate('.... . .-.. .-.. --- / .-- --- .-. .-.. -..', decode).output).toBe(
      'HELLO WORLD',
    );
  });

  it('round-trips every character in the table', () => {
    const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?\'!/()&:;=+-_"$@';
    expect(decodeMorse(encodeMorse(all).output).output).toBe(all);
  });

  it('accepts other word separators and look-alike symbols', () => {
    expect(decodeMorse('.- -...   -.-.').output).toBe('AB C');
    expect(decodeMorse('.- | -... /-.-.').output).toBe('A B C');
    expect(decodeMorse('··· −−− ···').output).toBe('SOS');
    expect(decodeMorse('•–– ___ •').output).toBe('WOE');
    expect(decodeMorse('\t... ---\t...  ').output).toBe('SOS');
  });

  it('keeps line breaks', () => {
    expect(decodeMorse('... --- ...\n\n.- -...').output).toBe('SOS\n\nAB');
  });

  it('can give lower case', () => {
    expect(translate('.... ..', { ...decode, letterCase: 'lower' }).output).toBe('hi');
  });

  it('marks unknown codes and lists them', () => {
    const result = translate('.... ........ ..', decode);
    expect(result.output).toBe('H�I');
    expect(result.notice?.text).toBe('1 code not recognised, shown as �: ........');
  });

  it('refuses input that is not Morse, naming what it found', () => {
    expect(() => translate('Hello', decode)).toThrow(ToolError);
    expect(() => translate('.- x', decode)).toThrow(
      'This does not look like Morse code: it contains “x”.',
    );
    expect(() => normaliseMorse('.- 🎉')).toThrow('it contains “🎉”');
  });

  it('returns nothing for empty input', () => {
    expect(translate('', decode)).toEqual({ output: '' });
    expect(translate(' / ', decode)).toEqual({ output: '' });
  });
});

describe('playback timing', () => {
  it('times PARIS at 43 units, the standard word', () => {
    expect(measureMorse('.--. .- .-. .. ...')).toEqual({ symbols: 14, units: 43 });
    // The standard counts PARIS plus a word gap as 50 units.
    expect(measureMorse('.--. .- .-. .. ... / .').units).toBe(43 + 7 + 1);
  });

  it('uses 1, 3 and 7 unit gaps', () => {
    expect(measureMorse('..')).toEqual({ symbols: 2, units: 3 });
    expect(measureMorse('. .')).toEqual({ symbols: 2, units: 5 });
    expect(measureMorse('. / .')).toEqual({ symbols: 2, units: 9 });
    expect(measureMorse('.\n.')).toEqual({ symbols: 2, units: 9 });
    expect(measureMorse('-')).toEqual({ symbols: 1, units: 3 });
    expect(measureMorse('')).toEqual({ symbols: 0, units: 0 });
  });

  it('makes a dot 60 ms at 20 words per minute', () => {
    expect(unitSeconds(20)).toBeCloseTo(0.06, 10);
    const { tones, total } = morseTimeline('.- .', 20);
    expect(tones).toHaveLength(3);
    expect(tones[0]?.start).toBeCloseTo(0, 10);
    expect(tones[0]?.duration).toBeCloseTo(0.06, 10);
    expect(tones[1]?.start).toBeCloseTo(0.12, 10);
    expect(tones[1]?.duration).toBeCloseTo(0.18, 10);
    expect(tones[2]?.start).toBeCloseTo(0.48, 10);
    expect(total).toBeCloseTo(0.54, 10);
  });

  it('refuses to schedule more than the playback limit', () => {
    const tooLong = '.'.repeat(MAX_PLAY_SYMBOLS + 1);
    expect(() => morseTimeline(tooLong, 20)).toThrow(ToolError);
    expect(() => morseTimeline(tooLong, 20)).toThrow('That is too long to play in one go.');
    expect(morseTimeline('.'.repeat(MAX_PLAY_SYMBOLS), 20).tones).toHaveLength(MAX_PLAY_SYMBOLS);
  });

  it('plays the Morse of whichever side holds it', () => {
    expect(playableMorse('sos', encode)).toBe('... --- ...');
    expect(playableMorse('··· −−−', decode)).toBe('... ---');
    expect(playableMorse('not morse', decode)).toBe('');
  });
});

describe('review cases', () => {
  it('handles tabs, CRLF, emoji-only and separator-only input', () => {
    expect(encodeMorse('A\tB').output).toBe('.- / -...');
    expect(encodeMorse('a\r\nb').output).toBe('.-\n-...');
    expect(encodeMorse('🎉').output).toBe('');
    expect(decodeMorse('/ / /').output).toBe('');
    expect(decodeMorse('.-\r\n-...').output).toBe('A\nB');
    expect(decodeMorse('...---...').unknown).toEqual(['...---...']);
    expect(translate('​', encode).notice).toBeDefined();
  });
  it('decodes large input but refuses to play past the limit', () => {
    const big = '.- '.repeat(300_000);
    expect(decodeMorse(big).output.length).toBe(300_000);
    expect(measureMorse(big).symbols).toBe(600_000);
    expect(() => morseTimeline(big, 20)).toThrow(ToolError);
  });
  it('times a line break as a word gap', () => {
    const t = morseTimeline('. .\n.', 20);
    expect(t.tones.map((x) => Math.round(x.start / 0.06))).toEqual([0, 4, 12]);
  });
});
