import { describe, expect, it } from 'vitest';
import {
  ALARM_BEEPS,
  Chime,
  HOUR,
  MINUTE,
  countdownProgress,
  formatClock,
  formatRemaining,
  idleCountdown,
  parseClock,
  pauseCountdown,
  remainingMs,
  resumeCountdown,
  settleCountdown,
  splitDuration,
  startCountdown,
} from './index';

describe('splitDuration', () => {
  it('splits into units', () => {
    expect(splitDuration(90061001)).toEqual({
      negative: false,
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 1,
      millis: 1,
    });
    expect(splitDuration(0)).toEqual({
      negative: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      millis: 0,
    });
    expect(splitDuration(-1500).negative).toBe(true);
    expect(splitDuration(-1500).seconds).toBe(1);
  });
});

describe('formatClock', () => {
  it('formats minutes and hours', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(62_000)).toBe('01:02');
    expect(formatClock(HOUR + 62_000)).toBe('1:01:02');
    expect(formatClock(62_000, { hours: true })).toBe('0:01:02');
    expect(formatClock(30 * HOUR)).toBe('30:00:00');
  });

  it('truncates hundredths rather than rounding up', () => {
    expect(formatClock(62_349, { centis: true })).toBe('01:02.34');
    expect(formatClock(59_999, { centis: true })).toBe('00:59.99');
    expect(formatClock(999)).toBe('00:00');
  });

  it('marks negative durations only when visible', () => {
    expect(formatClock(-62_000)).toBe('−01:02');
    expect(formatClock(-400)).toBe('00:00');
  });

  it('rounds remaining time up so 00:00 means done', () => {
    expect(formatRemaining(200)).toBe('00:01');
    expect(formatRemaining(60_000)).toBe('01:00');
    expect(formatRemaining(0)).toBe('00:00');
    expect(formatRemaining(-5)).toBe('00:00');
  });
});

describe('parseClock', () => {
  it('reads every shape', () => {
    expect(parseClock('1:02:03')).toBe(HOUR + 2 * MINUTE + 3000);
    expect(parseClock('2:03')).toBe(123_000);
    expect(parseClock('2:03.5')).toBe(123_500);
    expect(parseClock('45')).toBe(45_000);
    expect(parseClock('45', 'minutes')).toBe(45 * MINUTE);
    expect(parseClock('4.5', 'minutes')).toBe(270_000);
    expect(parseClock(' 0:00 ')).toBe(0);
  });

  it('refuses malformed durations with a reason', () => {
    expect(() => parseClock('')).toThrow('Enter a duration.');
    expect(() => parseClock('1:60')).toThrow('must be below 60');
    expect(() => parseClock('1.5:30')).toThrow('“1.5:30” is not a duration.');
    expect(() => parseClock('1:2:3:4')).toThrow('is not a duration');
    expect(() => parseClock('-5')).toThrow('is not a duration');
    expect(() => parseClock('五分')).toThrow('is not a duration');
    expect(() => parseClock('10001:00:00')).toThrow('longer than 10,000 hours');
    expect(() => parseClock('9'.repeat(100000))).toThrow('is not a duration');
  });
});

describe('countdown', () => {
  it('runs from timestamps, pauses and resumes', () => {
    let c = startCountdown(60_000, 1000);
    expect(remainingMs(c, 31_000)).toBe(30_000);
    c = pauseCountdown(c, 31_000);
    expect(c).toEqual({ status: 'paused', durationMs: 60_000, leftMs: 30_000 });
    expect(remainingMs(c, 999_999)).toBe(30_000);
    c = resumeCountdown(c, 100_000);
    expect(remainingMs(c, 110_000)).toBe(20_000);
    expect(countdownProgress(c, 110_000)).toBeCloseTo(2 / 3);
  });

  it('settles at the moment it was due, however late it is noticed', () => {
    const c = startCountdown(5000, 0);
    expect(settleCountdown(c, 4999)).toBe(c);
    expect(settleCountdown(c, 65_000)).toEqual({
      status: 'done',
      durationMs: 5000,
      endedAt: 5000,
    });
    expect(remainingMs(c, 65_000)).toBe(0);
    expect(pauseCountdown(c, 65_000).status).toBe('done');
  });

  it('leaves idle and done countdowns alone', () => {
    const idle = idleCountdown(-5);
    expect(idle.durationMs).toBe(0);
    expect(resumeCountdown(idle, 1)).toBe(idle);
    expect(countdownProgress(idle, 0)).toBe(0);
    expect(remainingMs(idleCountdown(7000), 0)).toBe(7000);
  });
});

describe('chime', () => {
  it('beeps in three rounds of two', () => {
    expect(ALARM_BEEPS).toHaveLength(6);
    expect(ALARM_BEEPS[0]).toEqual({ at: 0, hz: 880 });
  });

  it('says plainly when the browser has no Web Audio', () => {
    expect(() => new Chime().unlock()).toThrow('This browser cannot play sounds from a web page.');
    expect(new Chime().schedule(1000)).toBeTypeOf('function');
  });

  it('resumes interrupted contexts, recreates closed contexts, and wraps constructor throws', async () => {
    const { vi } = await import('vitest');
    const resumes: string[] = [];
    const closes: number[] = [];
    let nextId = 0;
    let shouldThrow = false;
    let instanceState: string = 'interrupted';

    class FakeAudioContext {
      readonly id = ++nextId;
      get state() {
        return instanceState;
      }
      resume() {
        resumes.push(this.state);
        return Promise.reject(new Error('rejected resume'));
      }
      close() {
        closes.push(this.id);
        return Promise.reject(new Error('rejected close'));
      }
      constructor() {
        if (shouldThrow) throw new DOMException('cap reached', 'NotSupportedError');
      }
    }

    vi.stubGlobal('AudioContext', FakeAudioContext);
    try {
      const chime = new Chime();
      chime.unlock();
      expect(resumes).toEqual(['interrupted']);
      expect(nextId).toBe(1);

      // Closed context is recreated on the next unlock().
      instanceState = 'closed';
      chime.unlock();
      expect(nextId).toBe(2);

      chime.close();
      expect(closes).toEqual([2]);

      shouldThrow = true;
      expect(() => new Chime().unlock()).toThrow(
        'This browser cannot play sounds from a web page.',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('review probes', () => {
  it('parses and formats edge durations', async () => {
    const tc = await import('./index');
    expect(tc.parseClock('0')).toBe(0);
    expect(tc.parseClock('59.999')).toBe(59_999);
    expect(tc.parseClock('1:00:00')).toBe(tc.HOUR);
    expect(tc.parseClock('10000:00:00')).toBe(10_000 * tc.HOUR);
    expect(() => tc.parseClock('10000:00:01')).toThrow();
    expect(() => tc.parseClock('1:60')).toThrow();
    expect(() => tc.parseClock('-5')).toThrow();
    expect(() => tc.parseClock('１:00')).toThrow();
    expect(() => tc.parseClock('1e3')).toThrow();
    expect(tc.formatClock(-500)).toBe('00:00');
    expect(tc.formatClock(100 * tc.HOUR + 1)).toBe('100:00:00');
    expect(tc.formatRemaining(1)).toBe('00:01');
    expect(tc.formatRemaining(-1)).toBe('00:00');
  });

  it('pausing after the end settles instead of going negative', async () => {
    const tc = await import('./index');
    const running = tc.startCountdown(1000, 0);
    expect(tc.pauseCountdown(running, 5000).status).toBe('done');
    expect(tc.countdownProgress(running, 5000)).toBe(1);
  });
});
