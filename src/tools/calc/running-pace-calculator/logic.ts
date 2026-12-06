import { formatClock, parseClock, SECOND } from '@/engines/timer-clock';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Exact by definition. */
export const KM_PER_MI = 1.609344;
export const RIEGEL_EXPONENT = 1.06;

export const RACES: readonly { label: string; km: number }[] = [
  { label: s.raceMile, km: KM_PER_MI },
  { label: s.race5k, km: 5 },
  { label: s.race10k, km: 10 },
  { label: s.raceHalf, km: 21.0975 },
  { label: s.raceMarathon, km: 42.195 },
];

/** Riegel (1981): T2 = T1 × (D2 / D1)^1.06. */
export function riegel(timeMs: number, fromKm: number, toKm: number): number {
  return timeMs * (toKm / fromKm) ** RIEGEL_EXPONENT;
}

/** Durations people read are rounded to the nearest second. */
export function clock(ms: number): string {
  return formatClock(Math.round(ms / SECOND) * SECOND);
}

export type Run = { km: number; timeMs: number };

/** Fills in whichever of pace, time and distance is being solved for. */
export function solveRun(options: Options): Run {
  const unitKm = (unit: 'km' | 'mi') => (unit === 'mi' ? KM_PER_MI : 1);
  const readDistance = () => {
    const value = options.distance;
    if (!Number.isFinite(value) || value <= 0) throw new ToolError(s.enterDistance);
    const km = value * unitKm(options.distanceUnit);
    if (km > 1000.001) throw new ToolError(s.distanceTooLong);
    return km;
  };
  const readTime = () => {
    const ms = parseClock(options.time, 'minutes');
    if (ms <= 0) throw new ToolError(s.zeroTime);
    return ms;
  };
  /** Milliseconds per kilometre. */
  const readPace = () => {
    const ms = parseClock(options.pace, 'minutes');
    if (ms <= 0) throw new ToolError(s.zeroPace);
    return ms / unitKm(options.paceUnit);
  };

  switch (options.solve) {
    case 'pace':
      return { km: readDistance(), timeMs: readTime() };
    case 'time': {
      const km = readDistance();
      return { km, timeMs: readPace() * km };
    }
    case 'distance': {
      const timeMs = readTime();
      const km = timeMs / readPace();
      if (km > 1000.001) throw new ToolError(s.distanceTooLong);
      return { km, timeMs };
    }
  }
}

export function paceReadout(options: Options): Readout {
  const { km, timeMs } = solveRun(options);
  const msPerKm = timeMs / km;
  const msPerMi = msPerKm * KM_PER_MI;
  const kmh = km / (timeMs / 3_600_000);
  const miles = km / KM_PER_MI;
  const distanceText = (value: number) => formatNumber(value, 2);

  const summary =
    options.solve === 'pace'
      ? s.summaryPace(clock(options.paceUnit === 'mi' ? msPerMi : msPerKm), options.paceUnit)
      : options.solve === 'time'
        ? s.summaryTime(clock(timeMs))
        : s.summaryDistance(
            distanceText(options.distanceUnit === 'mi' ? miles : km),
            options.distanceUnit,
          );

  return {
    summary: { tone: 'ok', text: summary },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.pacePerKm, value: clock(msPerKm) },
          { label: s.pacePerMi, value: clock(msPerMi) },
          { label: s.finishTime, value: clock(timeMs) },
        ],
      },
      {
        kind: 'rows',
        rows: [
          {
            label: s.distance,
            value: s.distanceKm(distanceText(km)),
            hint: s.distanceMi(distanceText(miles)),
          },
          {
            label: s.speed,
            value: s.speedKmh(formatNumber(kmh, 2)),
            hint: s.speedMph(formatNumber(kmh / KM_PER_MI, 2)),
          },
        ],
      },
      {
        kind: 'table',
        title: s.predictionsTitle,
        columns: [s.columnRace, s.columnTime, s.columnPaceKm, s.columnPaceMi],
        rows: RACES.map((race) => {
          const predicted = riegel(timeMs, km, race.km);
          return [
            race.label,
            clock(predicted),
            clock(predicted / race.km),
            clock((predicted / race.km) * KM_PER_MI),
          ];
        }),
        numeric: [1, 2, 3],
      },
      { kind: 'note', tone: 'info', text: s.predictionNote },
    ],
  };
}

/** A race distance in the unit the form shows, to four decimals. */
export function raceDistance(km: number, unit: 'km' | 'mi'): number {
  return Number((unit === 'mi' ? km / KM_PER_MI : km).toFixed(4));
}
