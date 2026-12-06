import { describe, expect, it } from 'vitest';
import { remainingMs, startCountdown } from '@/engines/timer-clock';
import {
  advance,
  initialCycle,
  nextPhase,
  phaseAfter,
  readSettings,
  sessionsUntilLong,
  type Cycle,
} from './logic';

const settings = readSettings({ focus: 25, short: 5, long: 15, every: 4 });
const M = 60_000;

describe('readSettings', () => {
  it('accepts the classic 25/5/15 and the extremes', () => {
    expect(settings).toEqual({ focus: 25, short: 5, long: 15, every: 4 });
    expect(() => readSettings({ focus: 1, short: 180, long: 1, every: 12 })).not.toThrow();
  });

  it('refuses lengths that are not whole minutes in range', () => {
    expect(() => readSettings({ ...settings, focus: 0 })).toThrow(
      'Phase lengths must be whole minutes from 1 to 180.',
    );
    expect(() => readSettings({ ...settings, short: 2.5 })).toThrow('whole minutes');
    expect(() => readSettings({ ...settings, long: 181 })).toThrow('whole minutes');
    expect(() => readSettings({ ...settings, focus: Number.NaN })).toThrow('whole minutes');
    expect(() => readSettings({ ...settings, every: 0 })).toThrow(
      'The long break comes after 1 to 12 focus sessions.',
    );
  });
});

describe('phase order', () => {
  it('runs focus, short break three times, then a long break', () => {
    const order: string[] = [];
    let cycle: Cycle = { ...initialCycle(settings), countdown: startCountdown(25 * M, 0) };
    for (let i = 0; i < 9; i++) {
      order.push(cycle.phase);
      cycle = nextPhase(cycle, 0, settings, true);
    }
    expect(order).toEqual([
      'focus',
      'short',
      'focus',
      'short',
      'focus',
      'short',
      'focus',
      'long',
      'focus',
    ]);
    expect(cycle.completedFocus).toBe(5);
  });

  it('takes a long break every time when set to 1', () => {
    expect(phaseAfter('focus', 1, { ...settings, every: 1 })).toBe('long');
    expect(phaseAfter('long', 1, settings)).toBe('focus');
  });

  it('counts sessions until the long break', () => {
    expect(sessionsUntilLong(0, settings)).toBe(4);
    expect(sessionsUntilLong(3, settings)).toBe(1);
    expect(sessionsUntilLong(4, settings)).toBe(4);
  });
});

describe('advance', () => {
  it('does nothing before the phase ends', () => {
    const cycle: Cycle = { ...initialCycle(settings), countdown: startCountdown(25 * M, 0) };
    expect(advance(cycle, 25 * M - 1, settings, true)).toEqual({ cycle, ended: [] });
  });

  it('starts the next phase when the last one ended, not when it was noticed', () => {
    const cycle: Cycle = { ...initialCycle(settings), countdown: startCountdown(25 * M, 0) };
    // The tab wakes 50 seconds late.
    const { cycle: next, ended } = advance(cycle, 25 * M + 50_000, settings, true);
    expect(ended).toEqual(['focus']);
    expect(next.phase).toBe('short');
    expect(remainingMs(next.countdown, 25 * M + 50_000)).toBe(5 * M - 50_000);
  });

  it('catches up across several phases after a long sleep', () => {
    const cycle: Cycle = { ...initialCycle(settings), countdown: startCountdown(25 * M, 0) };
    const { cycle: next, ended } = advance(cycle, 50 * M, settings, true);
    expect(ended).toEqual(['focus', 'short']);
    expect(next.phase).toBe('focus');
    expect(next.completedFocus).toBe(1);
    expect(remainingMs(next.countdown, 50 * M)).toBe(5 * M);
  });

  it('waits after each phase when not automatic', () => {
    const cycle: Cycle = { ...initialCycle(settings), countdown: startCountdown(25 * M, 0) };
    const { cycle: next, ended } = advance(cycle, 500 * M, settings, false);
    expect(ended).toEqual(['focus']);
    expect(next.countdown).toEqual({ status: 'idle', durationMs: 5 * M });
  });

  it('stops catching up after a bounded number of phases', () => {
    const quick = readSettings({ focus: 1, short: 1, long: 1, every: 1 });
    const cycle: Cycle = { ...initialCycle(quick), countdown: startCountdown(M, 0) };
    const { ended } = advance(cycle, 1e12, quick, true);
    expect(ended).toHaveLength(10_000);
  });
});
