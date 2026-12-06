import { describe, expect, it } from 'vitest';
import { formatRemaining, remainingMs, startCountdown } from '@/engines/timer-clock';
import { durationFrom, PRESET_MINUTES } from './logic';

describe('durationFrom', () => {
  it('converts minutes and seconds', () => {
    expect(durationFrom(5, 0)).toBe(300_000);
    expect(durationFrom(0, 1)).toBe(1000);
    expect(durationFrom(1440, 0)).toBe(86_400_000);
    expect(durationFrom(90, 30)).toBe(5_430_000);
  });

  it('refuses nothing, too much and fractions', () => {
    expect(() => durationFrom(0, 0)).toThrow('Set a time of at least one second.');
    expect(() => durationFrom(1440, 1)).toThrow('The timer runs for up to 24 hours.');
    expect(() => durationFrom(1e12, 0)).toThrow('up to 24 hours');
    expect(() => durationFrom(1.5, 0)).toThrow('must be whole numbers');
    expect(() => durationFrom(-1, 30)).toThrow('must be whole numbers');
    expect(() => durationFrom(1, 60)).toThrow('must be whole numbers');
    expect(() => durationFrom(Number.NaN, 0)).toThrow('must be whole numbers');
  });

  it('offers presets that are all valid', () => {
    for (const minutes of PRESET_MINUTES) expect(durationFrom(minutes, 0)).toBe(minutes * 60_000);
  });

  it('shows the time left correctly when a background tab wakes late', () => {
    const countdown = startCountdown(durationFrom(10, 0), 0);
    // Throttled to one wake-up a minute, the display is still exact.
    expect(formatRemaining(remainingMs(countdown, 61_000))).toBe('08:59');
    expect(formatRemaining(remainingMs(countdown, 700_000))).toBe('00:00');
  });
});
