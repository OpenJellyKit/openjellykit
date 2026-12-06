import { describe, expect, it } from 'vitest';
import { MIN_AUDIO_RATE, STALL_MS, createAudioClock } from './index';

/** A pair of clocks the test moves by hand. */
function fakeClocks(start = { audio: 0, at: 1000, running: true }) {
  const state = { ...start };
  const changes: boolean[] = [];
  const clock = createAudioClock(
    {
      audio: () => state.audio,
      running: () => state.running,
      monotonic: () => state.at,
    },
    (stalled) => changes.push(stalled),
  );
  /** Moves real time by `ms` and the audio clock by `rate` times as much. */
  const advance = (ms: number, rate = 1) => {
    state.at += ms;
    state.audio += (ms / 1000) * rate;
  };
  /** Advances in steps, reading the clock after each, like a tool's timer. */
  const run = (ms: number, rate = 1, step = 25) => {
    const readings: number[] = [];
    for (let done = 0; done < ms; done += step) {
      advance(step, rate);
      readings.push(clock.now());
    }
    return readings;
  };
  return { state, clock, changes, advance, run };
}

const increasing = (readings: number[]) =>
  readings.every((value, index) => index === 0 || value >= (readings[index - 1] ?? -Infinity));

describe('createAudioClock', () => {
  it('follows a running audio clock exactly and never reports a stall', () => {
    const { clock, changes, run, state } = fakeClocks({ audio: 2.5, at: 0, running: true });
    expect(clock.now()).toBe(2.5);
    run(10_000);
    expect(clock.now()).toBeCloseTo(state.audio, 9);
    expect(clock.stalled).toBe(false);
    expect(clock.toAudio(14)).toBe(14);
    expect(changes).toEqual([]);
  });

  it('gives a device that is slow to open the first window to start', () => {
    const { clock, changes, run } = fakeClocks();
    run(STALL_MS - 25, 0);
    // The device starts with only 25 ms of the window left.
    run(100, 1);
    expect(clock.stalled).toBe(false);
    run(5_000, 1);
    expect(changes).toEqual([]);
  });

  it('reports a clock that never moves, then keeps time from the monotonic clock', () => {
    const { clock, changes, run, advance } = fakeClocks();
    const first = run(STALL_MS, 0);
    expect(clock.stalled).toBe(true);
    expect(changes).toEqual([true]);
    // The timeline held at the audio clock's reading until the stall was found…
    expect(first.every((value) => value === 0)).toBe(true);
    // …and then moves at real time from there.
    advance(1000, 0);
    expect(clock.now()).toBeCloseTo(1, 9);
    run(60_000, 0, 500);
    expect(clock.now()).toBeCloseTo(61, 6);
    expect(changes).toEqual([true]);
  });

  it('reports a context that does not reach running, even if its clock moves', () => {
    const { clock, state, changes, run } = fakeClocks({ audio: 0, at: 0, running: false });
    run(STALL_MS, 1);
    expect(clock.stalled).toBe(true);
    expect(changes).toEqual([true]);
    state.running = true;
    run(STALL_MS * 2, 1);
    expect(clock.stalled).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it('treats a clock that creeps once started as stalled', () => {
    const { clock, run } = fakeClocks();
    run(1000, 1);
    expect(clock.stalled).toBe(false);
    run(STALL_MS * 2, MIN_AUDIO_RATE / 4);
    expect(clock.stalled).toBe(true);
  });

  it('returns to the audio clock when it starts later, without a jump', () => {
    const { clock, state, changes, run } = fakeClocks();
    const stalledPart = run(3_000, 0);
    expect(clock.stalled).toBe(true);
    const before = clock.now();
    // The device appears: the audio clock starts from where it was stuck.
    const runningPart = run(2_000, 1);
    expect(changes).toEqual([true, false]);
    expect(clock.stalled).toBe(false);
    const readings = [...stalledPart, before, ...runningPart];
    expect(increasing(readings)).toBe(true);
    // No step between readings is bigger than the 25 ms that passed.
    const steps = readings.slice(1).map((value, index) => value - (readings[index] ?? 0));
    expect(Math.max(...steps)).toBeLessThanOrEqual(0.025 + 1e-9);
    // From then on the timeline moves with the audio clock, offset by the time spent stalled.
    const offset = clock.now() - state.audio;
    run(1_000, 1);
    expect(clock.now() - state.audio).toBeCloseTo(offset, 9);
    expect(clock.toAudio(clock.now())).toBeCloseTo(state.audio, 9);
  });

  it('finds a stall in the middle of playing and recovers again', () => {
    const { changes, run } = fakeClocks();
    const readings = [...run(2_000, 1), ...run(2_000, 0), ...run(2_000, 1)];
    expect(changes).toEqual([true, false]);
    expect(increasing(readings)).toBe(true);
    // Real time was 6 s; at most one window's hold was lost to finding the stall.
    expect(readings.at(-1)).toBeGreaterThan(6 - (2 * STALL_MS) / 1000);
    expect(readings.at(-1)).toBeLessThanOrEqual(6 + 1e-9);
  });

  it('checks in a background tab that reads it once a second', () => {
    const { clock, changes, run } = fakeClocks();
    run(10_000, 1, 1000);
    expect(changes).toEqual([]);
    run(3_000, 0, 1000);
    expect(clock.stalled).toBe(true);
    expect(clock.now()).toBeGreaterThan(11.9);
  });

  it('never goes back, even if the audio clock does', () => {
    const { clock, state, run } = fakeClocks();
    run(1_000, 1);
    const high = clock.now();
    state.audio -= 0.5;
    expect(clock.now()).toBe(high);
  });
});
