import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  DISTANCE_IN_M,
  figure,
  parseTime,
  showClock,
  showTime,
  solveTrip,
  SPEED_IN_MS,
  TIME_IN_S,
  tripReadout,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = {
  solve: 'speed',
  distance: 150,
  distanceUnit: 'km',
  time: '1:45:00',
  timeUnit: 'h',
  speed: 80,
  speedUnit: 'kmh',
};

function headline(options: Options): string | undefined {
  const section = tripReadout(options).sections[0];
  return section?.kind === 'stats' ? section.stats[0]?.value : undefined;
}

describe('unit tables', () => {
  it('match the definitions', () => {
    expect(SPEED_IN_MS.kmh * 3.6).toBeCloseTo(1, 12);
    expect(SPEED_IN_MS.mph).toBeCloseTo(0.44704, 12);
    expect(SPEED_IN_MS.kn * 3600).toBeCloseTo(1852, 9);
    expect(DISTANCE_IN_M.mi / DISTANCE_IN_M.ft).toBeCloseTo(5280, 9);
    expect(DISTANCE_IN_M.yd / DISTANCE_IN_M.ft).toBeCloseTo(3, 12);
    expect(TIME_IN_S.d).toBe(24 * 60 * 60);
  });
});

describe('figure', () => {
  it('keeps about five significant figures', () => {
    expect(figure(0)).toBe('0');
    expect(figure(80)).toBe('80');
    expect(figure(85.7142857)).toBe('85.714');
    expect(figure(0.0123456)).toBe('0.012346');
    expect(figure(1234567.891)).toBe('1,234,567.89');
    expect(figure(1e-12)).toBe('1e-12');
  });

  it('never shows a tiny non-zero answer as 0', () => {
    expect(figure(3.0480000123e-16)).toBe('3.048e-16');
    expect(figure(1.23456789e-7)).toBe('1.2346e-7');
    expect(figure(-2e-9)).toBe('-2e-9');
    const tiny = tripReadout({
      ...base,
      solve: 'time',
      speed: 1e9,
      speedUnit: 'kmh',
      distance: 0.001,
      distanceUnit: 'ft',
    });
    expect(tiny.summary?.text).not.toContain('is 0 h');
    expect(
      headline({ ...base, solve: 'time', speed: 1e9, distance: 0.001, distanceUnit: 'ft' }),
    ).toBe('3.048e-16 h');
  });
});

describe('parseTime', () => {
  it('reads clock times', () => {
    expect(parseTime('1:45:00', 'h')).toBe(6300);
    expect(parseTime(' 2:30 ', 'h')).toBe(150);
    expect(parseTime('0:00:01.5', 's')).toBe(1.5);
  });

  it('reads plain numbers in the chosen unit', () => {
    expect(parseTime('1.5', 'h')).toBe(5400);
    expect(parseTime('.5', 'min')).toBe(30);
    expect(parseTime('2.', 'd')).toBe(172_800);
    expect(parseTime('90', 's')).toBe(90);
  });

  it('refuses what is not a time, with a message', () => {
    expect(() => parseTime('', 'h')).toThrow(s.enterTime);
    expect(() => parseTime('   ', 'h')).toThrow(ToolError);
    for (const text of ['abc', '-1', '1e3', '1,5', '١٢', '1 h', 'Infinity']) {
      expect(() => parseTime(text, 'h')).toThrow(s.notATime(text));
    }
    expect(() => parseTime('0', 'h')).toThrow(s.zeroTime);
    expect(() => parseTime('0:00', 'h')).toThrow(s.zeroTime);
    expect(() => parseTime('1:75', 'h')).toThrow(ToolError);
    expect(() => parseTime('120000', 'd')).toThrow(s.timeTooLong);
    expect(parseTime('115740', 'd')).toBe(115_740 * 86_400);
    expect(() => parseTime('9'.repeat(400), 's')).toThrow(s.timeTooLong);
  });
});

describe('solveTrip', () => {
  it('works out speed from distance and time', () => {
    const trip = solveTrip(base);
    expect(trip.metresPerSecond * 3.6).toBeCloseTo(150 / 1.75, 10);
    expect(headline(base)).toBe('85.714 km/h');
    expect(
      headline({
        ...base,
        distance: 100,
        distanceUnit: 'm',
        time: '9.58',
        timeUnit: 's',
        speedUnit: 'ms',
      }),
    ).toBe('10.438 m/s');
  });

  it('works out distance from speed and time, across units', () => {
    const options: Options = {
      ...base,
      solve: 'distance',
      speed: 60,
      speedUnit: 'mph',
      time: '2.5',
    };
    expect(solveTrip(options).metres).toBeCloseTo(150 * 1609.344, 6);
    expect(headline(options)).toBe('241.4 km');
    expect(headline({ ...options, distanceUnit: 'mi' })).toBe('150 mi');
    expect(
      headline({
        ...base,
        solve: 'distance',
        speed: 1,
        speedUnit: 'kn',
        time: '1',
        distanceUnit: 'nmi',
      }),
    ).toBe('1 nmi');
  });

  it('works out time from speed and distance', () => {
    const options: Options = { ...base, solve: 'time', distance: 42.195, speed: 12 };
    expect(solveTrip(options).seconds).toBeCloseTo(12_658.5, 6);
    expect(headline(options)).toBe('3.5163 h');
    expect(showClock(solveTrip(options).seconds)).toBe('3:30:59');
    expect(tripReadout(options).summary?.text).toBe(s.summaryTime('3.5163 h', '3:30:59'));
    expect(headline({ ...options, timeUnit: 'd', distance: 2400, speed: 50 })).toBe('2 days');
    expect(headline({ ...options, timeUnit: 'd', distance: 1200, speed: 50 })).toBe('1 day');
  });

  it('is consistent whichever quantity is solved', () => {
    for (const speedUnit of Object.keys(SPEED_IN_MS) as Options['speedUnit'][]) {
      for (const distanceUnit of Object.keys(DISTANCE_IN_M) as Options['distanceUnit'][]) {
        const forward = solveTrip({ ...base, solve: 'speed', speedUnit, distanceUnit });
        const speed = forward.metresPerSecond / SPEED_IN_MS[speedUnit];
        const back = solveTrip({ ...base, solve: 'distance', speed, speedUnit, distanceUnit });
        expect(back.metres / DISTANCE_IN_M[distanceUnit]).toBeCloseTo(150, 8);
        const time = solveTrip({ ...base, solve: 'time', speed, speedUnit, distanceUnit });
        expect(time.seconds).toBeCloseTo(6300, 6);
      }
    }
  });

  it('ignores the input that is being solved for', () => {
    expect(solveTrip({ ...base, speed: Number.NaN }).metres).toBe(150_000);
    expect(solveTrip({ ...base, solve: 'distance', distance: -1 }).seconds).toBe(6300);
    expect(solveTrip({ ...base, solve: 'time', time: 'nonsense' }).seconds).toBeCloseTo(6750, 9);
  });

  it('refuses missing, zero, negative and oversized inputs', () => {
    expect(() => solveTrip({ ...base, distance: 0 })).toThrow(s.enterDistance);
    expect(() => solveTrip({ ...base, distance: -5 })).toThrow(s.enterDistance);
    expect(() => solveTrip({ ...base, distance: Number.NaN })).toThrow(s.enterDistance);
    expect(() => solveTrip({ ...base, solve: 'time', speed: 0 })).toThrow(s.enterSpeed);
    expect(() => solveTrip({ ...base, solve: 'time', speed: Infinity })).toThrow(s.enterSpeed);
    expect(() => solveTrip({ ...base, distance: 1e10 })).toThrow(s.inputTooLarge);
    expect(() => solveTrip({ ...base, time: '' })).toThrow(s.enterTime);
  });

  it('refuses a worked-out time beyond the limit rather than a garbled clock', () => {
    const slow = {
      ...base,
      solve: 'time',
      speed: 1e-9,
      distance: 1e9,
      distanceUnit: 'nmi',
    } as const;
    expect(() => solveTrip(slow)).toThrow(s.answerTooLong);
    // Right at the limit still answers.
    const edge = solveTrip({
      ...base,
      solve: 'time',
      speed: 1,
      speedUnit: 'ms',
      distance: 1e9,
      distanceUnit: 'm',
    });
    expect(edge.seconds).toBe(1e9);
  });

  it('handles extreme but valid combinations without breaking', () => {
    const huge = tripReadout({
      ...base,
      solve: 'distance',
      speed: 1e9,
      speedUnit: 'kmh',
      time: '115740',
      timeUnit: 'd',
    });
    expect(huge.summary?.tone).toBe('ok');
    const tiny = tripReadout({
      ...base,
      solve: 'time',
      speed: 1e9,
      speedUnit: 'kmh',
      distance: 0.001,
      distanceUnit: 'ft',
    });
    expect(tiny.summary?.tone).toBe('ok');
  });
});

describe('showTime', () => {
  it('uses singular and plural day labels', () => {
    expect(showTime(86_400, 'd')).toBe('1 day');
    expect(showTime(129_600, 'd')).toBe('1.5 days');
    expect(showTime(90, 'min')).toBe('1.5 min');
  });
});
