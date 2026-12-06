import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import {
  checkPassword,
  humanTime,
  knownWords,
  MAX_ANALYSED,
  scoreLabel,
  strengthReadout,
  type Strength,
} from './logic';
import { s } from './strings';

function table(sections: ReadoutSection[]): string[][] {
  const found = sections.find((section) => section.kind === 'table');
  return found?.kind === 'table' ? found.rows : [];
}

describe('checkPassword', () => {
  it('rates the most common passwords as very weak', async () => {
    for (const password of ['password', 'qwertyuiop', '123456']) {
      const strength = await checkPassword(password);
      expect(strength.score).toBe(0);
      expect(table(strengthReadout(strength).sections)[0]?.[1]).toBe(s.commonPassword);
    }
  });

  it('rates a long passphrase and a long random string as very strong', async () => {
    expect((await checkPassword('correct horse battery staple')).score).toBe(4);
    expect((await checkPassword('xK9#mQ2$vL7@pR4!')).score).toBe(4);
  });

  it('names the patterns it found', async () => {
    const kinds = async (password: string) =>
      table(strengthReadout(await checkPassword(password)).sections).map((row) => row[1]);
    expect(await kinds('abcabcabc')).toEqual([s.repeat]);
    expect(await kinds('19/07/1985')).toEqual([s.date]);
    expect(await kinds('drowssap')).toEqual([s.commonPassword]);
    const reversed = table(strengthReadout(await checkPassword('drowssap')).sections)[0];
    expect(reversed?.[2]).toContain(s.reversed);
  });

  it('treats the words you give as known to an attacker', async () => {
    const without = await checkPassword('zanzibarfox1');
    const withWords = await checkPassword('zanzibarfox1', knownWords('Zanzibar, fox'));
    expect(withWords.guessesLog10).toBeLessThan(without.guessesLog10);
    expect(table(strengthReadout(withWords).sections).map((row) => row[1])).toContain(s.yourWord);
  });

  it('handles Unicode passwords and counts characters as people see them', async () => {
    const strength = await checkPassword('mañana-東京-👩‍💻');
    expect(strength.length).toBe(11);
    expect(strength.score).toBeGreaterThanOrEqual(0);
  });

  it('notes when a very long password is only partly analysed', async () => {
    const long = await checkPassword('a1b2'.repeat(100));
    expect(long.truncated).toBe(true);
    expect(JSON.stringify(strengthReadout(long))).toContain(s.lengthNote(MAX_ANALYSED));
    expect((await checkPassword('short')).truncated).toBe(false);
  });

  it('copes with a single character and with hostile repetition quickly', async () => {
    expect((await checkPassword('a')).score).toBe(0);
    const started = Date.now();
    await checkPassword('ab'.repeat(5000));
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('knownWords', () => {
  it('splits on commas, semicolons and spaces, lower-cases and removes repeats', () => {
    expect(knownWords(' Ada, Lovelace;ada\nLONDON ')).toEqual(['ada', 'lovelace', 'london']);
    expect(knownWords('')).toEqual([]);
  });
});

describe('humanTime', () => {
  it('uses the largest whole unit', () => {
    expect(humanTime(0)).toBe(s.instantly);
    expect(humanTime(0.4)).toBe(s.instantly);
    expect(humanTime(1)).toBe('1 second');
    expect(humanTime(59)).toBe('59 seconds');
    expect(humanTime(60)).toBe('1 minute');
    expect(humanTime(3 * 3600)).toBe('3 hours');
    expect(humanTime(2 * 86400)).toBe('2 days');
    expect(humanTime(90 * 86400)).toBe('3 months');
    expect(humanTime(5 * 365 * 86400)).toBe('5 years');
    expect(humanTime(1e12)).toBe(s.centuries);
    expect(humanTime(Number.NaN)).toBe(s.instantly);
  });
});

describe('strengthReadout', () => {
  const base: Strength = {
    score: 2,
    guessesLog10: 7,
    crack: { onlineThrottled: 1e8, onlineFast: 1e6, offlineSlow: 1e3, offlineFast: 0.001 },
    warning: 'A warning.',
    suggestions: ['One.', 'Two.'],
    sequence: [],
    length: 11,
    truncated: false,
  };

  it('labels every score and colours the verdict by it', () => {
    expect([0, 1, 2, 3, 4].map(scoreLabel)).toEqual([
      s.veryWeak,
      s.weak,
      s.fair,
      s.strong,
      s.veryStrong,
    ]);
    expect(strengthReadout({ ...base, score: 0 }).summary?.tone).toBe('danger');
    expect(strengthReadout(base).summary?.tone).toBe('warn');
    expect(strengthReadout({ ...base, score: 4 }).summary?.tone).toBe('ok');
    expect(strengthReadout(base).summary?.text).toBe(s.verdict(s.fair, s.instantly));
  });

  it('shows guesses as a power of ten and the equivalent bits', () => {
    const json = JSON.stringify(strengthReadout(base));
    expect(json).toContain(s.guessesPower('7'));
    expect(json).toContain(s.bitsValue('23'));
  });

  it('shows the warning and every suggestion, and no pattern table when there is none', () => {
    const readout = strengthReadout(base);
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.map((note) => (note.kind === 'note' ? note.text : ''))).toEqual([
      'A warning.',
      'One.',
      'Two.',
      s.privacy,
    ]);
    expect(table(readout.sections)).toEqual([]);
  });
});
