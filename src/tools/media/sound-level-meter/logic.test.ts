import { describe, expect, it } from 'vitest';
import { SILENCE_DB, peakOf, rmsOf, toDbfs } from '@/engines/media-capture';
import {
  CLIP_DB,
  FLOOR_DB,
  HISTORY_POINTS,
  HISTORY_STEP_MS,
  LevelSession,
  MAX_GAP_MS,
  TIME_CONSTANT_MS,
  historyPoints,
  historySummary,
  levelFraction,
  levelText,
  processingKept,
  processingWarning,
  signedDb,
} from './logic';

const level = (rmsDb: number, peakDb = rmsDb + 3) => ({ rmsDb, peakDb });

/** Feeds a steady level every `step` ms for `ms` ms, starting at `from`. Returns the end time. */
function feed(session: LevelSession, db: number, from: number, ms: number, step = 16) {
  let now = from;
  for (; now <= from + ms; now += step) session.push(level(db), now);
  return now;
}

describe('dBFS of known signals', () => {
  it('reads a full-scale sine at −3.01 dBFS RMS and 0 dBFS peak', () => {
    const sine = Float32Array.from({ length: 4800 }, (_, n) =>
      Math.sin((2 * Math.PI * 1000 * n) / 48_000),
    );
    expect(toDbfs(rmsOf(sine))).toBeCloseTo(-3.01, 2);
    expect(toDbfs(peakOf(sine))).toBeCloseTo(0, 3);
    const half = sine.map((value) => value / 2);
    expect(toDbfs(rmsOf(half))).toBeCloseTo(-9.03, 2);
  });
});

describe('LevelSession', () => {
  it('starts at the first reading and reports nothing before it', () => {
    const session = new LevelSession();
    expect(session.snapshot()).toBeNull();
    session.push(level(-30, -24), 0);
    expect(session.snapshot()).toMatchObject({
      current: -30,
      peak: -24,
      minimum: -30,
      maximum: -30,
      average: -30,
      durationMs: 0,
      clipped: false,
    });
  });

  it('follows a step with the Fast time constant: 63% of the way in 125 ms', () => {
    const session = new LevelSession(TIME_CONSTANT_MS.fast);
    session.push(level(-60), 0);
    session.push(level(-20), 125);
    // In power: 1e-6 + (1e-2 − 1e-6)(1 − e^−1) ≈ 6.32e-3, which is −22.0 dBFS.
    expect(session.snapshot()?.current).toBeCloseTo(
      10 * Math.log10(1e-6 + (1e-2 - 1e-6) * (1 - Math.exp(-1))),
      6,
    );
    const slow = new LevelSession(TIME_CONSTANT_MS.slow);
    slow.push(level(-60), 0);
    slow.push(level(-20), 125);
    expect(slow.snapshot()?.current).toBeLessThan(-28);
  });

  it('gives the same answer however often it is fed', () => {
    const coarse = new LevelSession();
    const fine = new LevelSession();
    coarse.push(level(-50), 0);
    fine.push(level(-50), 0);
    coarse.push(level(-10), 200);
    for (let t = 8; t <= 200; t += 8) fine.push(level(-10), t);
    expect(fine.snapshot()?.current).toBeCloseTo(coarse.snapshot()?.current ?? 0, 6);
  });

  it('keeps the minimum, maximum and energy average', () => {
    const session = new LevelSession();
    feed(session, -20, feed(session, -40, 0, 2000), 2000);
    const snapshot = session.snapshot();
    expect(snapshot?.minimum).toBeCloseTo(-40, 6);
    expect(snapshot?.maximum).toBeCloseTo(-20, 3);
    // Two equal stretches at −40 and −20: the energy average is 10·log10((1e-4 + 1e-2)/2) ≈ −22.97,
    // far above the plain average of the decibels (−30).
    expect(snapshot?.average).toBeCloseTo(10 * Math.log10((1e-4 + 1e-2) / 2), 0);
    expect(snapshot?.durationMs).toBeGreaterThan(3900);
  });

  it('holds the highest peak until it is reset, and notices clipping', () => {
    const session = new LevelSession();
    session.push(level(-30, -12), 0);
    session.push(level(-30, -6), 16);
    session.push(level(-30, -18), 32);
    expect(session.snapshot()?.peak).toBe(-6);
    expect(session.snapshot()?.clipped).toBe(false);
    session.push(level(-3, CLIP_DB), 48);
    expect(session.snapshot()?.clipped).toBe(true);
    session.resetPeak();
    expect(session.snapshot()).toMatchObject({ peak: SILENCE_DB, clipped: false });
    session.push(level(-30, -15), 64);
    expect(session.snapshot()?.peak).toBe(-15);
    // The session figures survive a peak reset.
    expect(session.snapshot()?.maximum).toBeGreaterThan(-30);
  });

  it('records a point every step and keeps one minute', () => {
    const session = new LevelSession();
    feed(session, -30, 0, 1000);
    // Fed until 992 ms: points at 0, 100 … 900.
    expect(session.snapshot()?.history.length).toBe(1000 / HISTORY_STEP_MS);
    feed(session, -30, 1016, 120_000);
    expect(session.snapshot()?.history.length).toBe(HISTORY_POINTS);
  });

  it('leaves a hidden tab out of the average and does not fill the graph with copies', () => {
    const session = new LevelSession();
    let now = feed(session, -40, 0, 1000);
    const points = session.snapshot()?.history.length ?? 0;
    const measured = session.snapshot()?.durationMs ?? 0;
    // Ten minutes with no readings, then one.
    now += 600_000;
    session.push(level(-40), now);
    expect(session.snapshot()?.durationMs).toBe(measured + MAX_GAP_MS);
    expect(session.snapshot()?.history.length).toBe(points + 1);
  });

  it('treats silence and nonsense as the floor', () => {
    const session = new LevelSession();
    session.push({ rmsDb: SILENCE_DB, peakDb: SILENCE_DB }, 0);
    session.push({ rmsDb: Number.NaN, peakDb: Number.NaN }, 16);
    expect(session.snapshot()).toMatchObject({ current: SILENCE_DB, peak: SILENCE_DB });
  });

  it('changes response without losing the session, and resets', () => {
    const session = new LevelSession();
    feed(session, -30, 0, 500);
    session.setTimeConstant(TIME_CONSTANT_MS.slow);
    session.push(level(-10), 616);
    // The last reading before was at 496 ms; 120 ms on, Slow has moved 11% of the way in power.
    expect(session.snapshot()?.current).toBeCloseTo(
      10 * Math.log10(1e-3 + (1e-1 - 1e-3) * (1 - Math.exp(-120 / 1000))),
      6,
    );
    session.reset();
    expect(session.snapshot()).toBeNull();
    session.push(level(-50), 1000);
    expect(session.snapshot()).toMatchObject({ current: -50, minimum: -50, maximum: -50 });
  });
});

describe('figures and graph', () => {
  it('writes levels with a true minus sign', () => {
    expect(levelText(-23.44)).toBe('−23.4 dBFS');
    expect(levelText(0)).toBe('0.0 dBFS');
    expect(levelText(-0.01)).toBe('0.0 dBFS');
    expect(levelText(SILENCE_DB)).toBe('Silent');
    expect(levelText(Number.NaN)).toBe('Silent');
    expect(signedDb(-6.02)).toBe('−6.0');
  });

  it('places levels between the floor and full scale', () => {
    expect(levelFraction(FLOOR_DB)).toBe(0);
    expect(levelFraction(-120)).toBe(0);
    expect(levelFraction(-40)).toBe(0.5);
    expect(levelFraction(0)).toBe(1);
    expect(levelFraction(6)).toBe(1);
    expect(levelFraction(Number.NaN)).toBe(0);
  });

  it('draws the newest point at the right edge, louder higher', () => {
    expect(historyPoints([], 600, 100)).toBe('');
    expect(historyPoints([-40], 600, 100)).toBe('600.0,50.0');
    const points = historyPoints([-80, 0], 599, 80).split(' ');
    expect(points).toEqual(['598.0,80.0', '599.0,0.0']);
    const full = historyPoints(new Array<number>(HISTORY_POINTS).fill(-20), 600, 100).split(' ');
    expect(full[0]).toBe('0.0,25.0');
    expect(full).toHaveLength(HISTORY_POINTS);
  });

  it('describes the graph in words', () => {
    expect(historySummary([])).toBe('Level history: nothing measured yet.');
    expect(historySummary(new Array<number>(50).fill(-30).concat([-12, -45]))).toBe(
      'Level over the last 5 seconds: lowest −45.0 dBFS, highest −12.0 dBFS, now −45.0 dBFS.',
    );
  });

  it('names the processing a browser would not turn off', () => {
    expect(processingKept({})).toEqual([]);
    expect(processingWarning({ autoGainControl: false, noiseSuppression: false })).toBeNull();
    expect(processingWarning({ echoCancellation: 'all' })).toBe(
      'This browser kept echo cancellation on, so levels may be evened out and are less comparable.',
    );
    expect(processingWarning({ autoGainControl: true })).toBe(
      'This browser kept automatic gain on, so levels may be evened out and are less comparable.',
    );
    expect(
      processingWarning({ autoGainControl: true, noiseSuppression: true, echoCancellation: true }),
    ).toBe(
      'This browser kept automatic gain, noise suppression, and echo cancellation on, so levels may be evened out and are less comparable.',
    );
  });
});
