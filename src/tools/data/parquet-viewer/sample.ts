import { code } from '@/lib/strings';
import { s } from './strings';
import { listColumn, listValue, writeParquet, type Row, type SchemaSpec } from './writer';

/*
 * The sample: forty hours of hourly readings from three weather stations, written with the types a
 * real export uses (a microsecond timestamp, a decimal, a date, a list, nulls for gaps) and in
 * two row groups, some columns Snappy-compressed. Built in code, so nothing is downloaded.
 */

const STATIONS = [s.stationHarbour, s.stationRidge, s.stationValley];
const HOURS = 40;

/** A small deterministic generator, so the sample is the same every time. */
function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

const COLUMNS: SchemaSpec[] = [
  { name: 'reading_id', physical: 'INT64', repetition: 'REQUIRED' },
  { name: 'station', physical: 'BYTE_ARRAY', repetition: 'REQUIRED', converted: 'UTF8' },
  {
    name: 'observed_at',
    physical: 'INT64',
    repetition: 'REQUIRED',
    logical: { type: 'TIMESTAMP', utc: true, unit: 'MICROS' },
  },
  { name: 'local_date', physical: 'INT32', repetition: 'REQUIRED', converted: 'DATE' },
  { name: 'temperature_c', physical: 'DOUBLE', repetition: 'OPTIONAL' },
  {
    name: 'rainfall_mm',
    physical: 'INT32',
    repetition: 'OPTIONAL',
    converted: 'DECIMAL',
    scale: 2,
    precision: 6,
    logical: { type: 'DECIMAL', scale: 2, precision: 6 },
  },
  { name: 'wind_gust', physical: 'BOOLEAN', repetition: 'REQUIRED' },
  listColumn('alerts', { physical: 'BYTE_ARRAY', converted: 'UTF8', logical: { type: 'STRING' } }),
];

export function buildSample(): Uint8Array {
  const random = generator(20_240_301);
  const start = 1_709_251_200_000_000n; // 2024-03-01T00:00:00Z in microseconds
  const rows: Row[] = [];
  for (let hour = 0; hour < HOURS; hour++) {
    STATIONS.forEach((station, index) => {
      const base = [11, 4, 8][index] ?? 8;
      const swing = Math.sin(((hour % 24) - 9) * (Math.PI / 12)) * 5;
      const temperature = Math.round((base + swing + (random() - 0.5) * 2) * 10) / 10;
      const rain = random() < 0.3 ? Math.round(random() * 640) : 0;
      const gust = random() < 0.15;
      const alerts: string[] = [];
      if (rain > 400) alerts.push(code`heavy-rain`);
      if (gust) alerts.push(code`gale`);
      if (temperature < 1) alerts.push(code`frost`);
      rows.push({
        reading_id: BigInt(hour * STATIONS.length + index + 1),
        station,
        observed_at: start + BigInt(hour) * 3_600_000_000n,
        local_date: 19_783 + Math.floor(hour / 24),
        // A sensor gap now and then: the reading is missing, not zero.
        temperature_c: (hour + index) % 17 === 5 ? null : temperature,
        rainfall_mm: (hour * 3 + index) % 23 === 7 ? null : rain,
        wind_gust: gust,
        alerts: listValue(alerts),
      });
    });
  }
  return writeParquet({
    columns: COLUMNS,
    rows,
    rowGroups: [72, rows.length - 72],
    codecs: { station: 'SNAPPY', observed_at: 'SNAPPY', 'alerts.list.element': 'SNAPPY' },
    createdBy: code`sample writer (weather stations)`,
    keyValues: [{ key: 'source', value: code`three weather stations, hourly, March 2024` }],
  });
}
