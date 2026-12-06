import { formatClock, parseClock, SECOND } from '@/engines/timer-clock';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Largest speed or distance the form takes, in its own unit. */
export const MAX_INPUT = 1e9;
/** Longest time the form takes: about 317 years. */
export const MAX_SECONDS = 1e10;

export type SpeedUnit = Options['speedUnit'];
export type DistanceUnit = Options['distanceUnit'];
export type TimeUnit = Options['timeUnit'];

/** Metres per second in one of each unit. All exact by definition. */
export const SPEED_IN_MS: Record<SpeedUnit, number> = {
  kmh: 1000 / 3600,
  mph: 1609.344 / 3600,
  ms: 1,
  kn: 1852 / 3600,
  fts: 0.3048,
};

/** Metres in one of each unit. All exact by definition. */
export const DISTANCE_IN_M: Record<DistanceUnit, number> = {
  km: 1000,
  m: 1,
  mi: 1609.344,
  nmi: 1852,
  ft: 0.3048,
  yd: 0.9144,
};

export const TIME_IN_S: Record<TimeUnit, number> = { s: 1, min: 60, h: 3600, d: 86_400 };

const SPEED_ORDER: readonly SpeedUnit[] = ['kmh', 'mph', 'ms', 'kn', 'fts'];
const DISTANCE_ORDER: readonly DistanceUnit[] = ['km', 'mi', 'm', 'nmi', 'ft', 'yd'];
const TIME_ORDER: readonly TimeUnit[] = ['h', 'min', 's', 'd'];

const SPEED_SHORT: Record<SpeedUnit, string> = {
  kmh: s.kmhShort,
  mph: s.mphShort,
  ms: s.msShort,
  kn: s.knShort,
  fts: s.ftsShort,
};
const DISTANCE_SHORT: Record<DistanceUnit, string> = {
  km: s.kmShort,
  m: s.mShort,
  mi: s.miShort,
  nmi: s.nmiShort,
  ft: s.ftShort,
  yd: s.ydShort,
};
const SPEED_LONG: Record<SpeedUnit, string> = {
  kmh: s.kmh,
  mph: s.mph,
  ms: s.ms,
  kn: s.kn,
  fts: s.fts,
};
const DISTANCE_LONG: Record<DistanceUnit, string> = {
  km: s.km,
  m: s.m,
  mi: s.mi,
  nmi: s.nmi,
  ft: s.ft,
  yd: s.yd,
};
const TIME_LONG: Record<TimeUnit, string> = { s: s.sec, min: s.min, h: s.hr, d: s.day };

/**
 * About five significant figures, but never fewer than two decimals for
 * small values or more than ten: 80, 49.71, 0.012346.
 */
export function figure(value: number): string {
  if (value === 0) return '0';
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  // Ten decimals would round these to 0, so a real answer would read as nothing.
  if (magnitude < -6) return Number(value.toPrecision(5)).toExponential();
  const digits = Math.min(10, Math.max(2, 4 - magnitude));
  return formatNumber(value, digits);
}

function timeUnitLabel(unit: TimeUnit, value: number): string {
  switch (unit) {
    case 's':
      return s.secShort;
    case 'min':
      return s.minShort;
    case 'h':
      return s.hrShort;
    case 'd':
      return s.dayShort(value);
  }
}

export function showSpeed(ms: number, unit: SpeedUnit): string {
  return s.withUnit(figure(ms / SPEED_IN_MS[unit]), SPEED_SHORT[unit]);
}

export function showDistance(m: number, unit: DistanceUnit): string {
  return s.withUnit(figure(m / DISTANCE_IN_M[unit]), DISTANCE_SHORT[unit]);
}

export function showTime(seconds: number, unit: TimeUnit): string {
  const value = seconds / TIME_IN_S[unit];
  const text = figure(value);
  return s.withUnit(text, timeUnitLabel(unit, Number(text.replace(/,/g, ''))));
}

/** h:mm:ss, rounded to the nearest second. */
export function showClock(seconds: number): string {
  return formatClock(Math.round(seconds) * SECOND, { hours: true });
}

/**
 * Reads a time as h:mm:ss or m:ss (through the shared clock parser) or as a
 * plain decimal number in `unit`. Returns seconds.
 */
export function parseTime(text: string, unit: TimeUnit): number {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.enterTime, { detail: s.timeShape });
  let seconds: number;
  if (trimmed.includes(':')) {
    seconds = parseClock(trimmed) / SECOND;
  } else {
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
      throw new ToolError(s.notATime(trimmed), { detail: s.timeShape });
    }
    seconds = Number(trimmed) * TIME_IN_S[unit];
  }
  if (!(seconds > 0)) throw new ToolError(s.zeroTime);
  if (seconds > MAX_SECONDS) throw new ToolError(s.timeTooLong);
  return seconds;
}

function readPositive(value: number, message: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new ToolError(message);
  if (value > MAX_INPUT) throw new ToolError(s.inputTooLarge);
  return value;
}

/** All three quantities in SI units, with the missing one worked out. */
export type Trip = { metresPerSecond: number; metres: number; seconds: number };

export function solveTrip(options: Options): Trip {
  const readSpeed = () =>
    readPositive(options.speed, s.enterSpeed) * SPEED_IN_MS[options.speedUnit];
  const readDistance = () =>
    readPositive(options.distance, s.enterDistance) * DISTANCE_IN_M[options.distanceUnit];
  const readTime = () => parseTime(options.time, options.timeUnit);

  let trip: Trip;
  switch (options.solve) {
    case 'speed': {
      const metres = readDistance();
      const seconds = readTime();
      trip = { metresPerSecond: metres / seconds, metres, seconds };
      break;
    }
    case 'distance': {
      const metresPerSecond = readSpeed();
      const seconds = readTime();
      trip = { metresPerSecond, metres: metresPerSecond * seconds, seconds };
      break;
    }
    case 'time': {
      const metresPerSecond = readSpeed();
      const metres = readDistance();
      trip = { metresPerSecond, metres, seconds: metres / metresPerSecond };
      // Past this the h:mm:ss reading loses whole seconds to float precision.
      if (trip.seconds > MAX_SECONDS) throw new ToolError(s.answerTooLong);
      break;
    }
  }
  if (![trip.metresPerSecond, trip.metres, trip.seconds].every(Number.isFinite)) {
    throw new ToolError(s.tooLarge);
  }
  return trip;
}

export function tripReadout(options: Options): Readout {
  const trip = solveTrip(options);
  const speed = showSpeed(trip.metresPerSecond, options.speedUnit);
  const distance = showDistance(trip.metres, options.distanceUnit);
  const time = showTime(trip.seconds, options.timeUnit);
  const clock = showClock(trip.seconds);

  const timeStat = { label: s.time, value: time, hint: s.clockHint(clock) };
  const speedStat = { label: s.speed, value: speed };
  const distanceStat = { label: s.distance, value: distance };

  switch (options.solve) {
    case 'speed':
      return {
        summary: { tone: 'ok', text: s.summarySpeed(speed) },
        sections: [
          { kind: 'stats', stats: [speedStat, distanceStat, timeStat] },
          {
            kind: 'rows',
            title: s.equivalents,
            rows: SPEED_ORDER.map((unit) => ({
              label: SPEED_LONG[unit],
              value: showSpeed(trip.metresPerSecond, unit),
              copy: true,
            })),
          },
          { kind: 'note', tone: 'info', text: s.formulaSpeed },
        ],
      };
    case 'distance':
      return {
        summary: { tone: 'ok', text: s.summaryDistance(distance) },
        sections: [
          { kind: 'stats', stats: [distanceStat, speedStat, timeStat] },
          {
            kind: 'rows',
            title: s.equivalents,
            rows: DISTANCE_ORDER.map((unit) => ({
              label: DISTANCE_LONG[unit],
              value: showDistance(trip.metres, unit),
              copy: true,
            })),
          },
          { kind: 'note', tone: 'info', text: s.formulaDistance },
        ],
      };
    case 'time':
      return {
        summary: { tone: 'ok', text: s.summaryTime(time, clock) },
        sections: [
          { kind: 'stats', stats: [timeStat, speedStat, distanceStat] },
          {
            kind: 'rows',
            title: s.equivalents,
            rows: [
              { label: s.asClock, value: clock, mono: true, copy: true },
              ...TIME_ORDER.map((unit) => ({
                label: TIME_LONG[unit],
                value: showTime(trip.seconds, unit),
                copy: true,
              })),
            ],
          },
          { kind: 'note', tone: 'info', text: s.formulaTime },
        ],
      };
  }
}
