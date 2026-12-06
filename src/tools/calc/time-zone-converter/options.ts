import { supportedZones, zoneLabel } from '@/engines/time-zones';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/*
 * The defaults are added by hand so that they stay choosable in browsers that
 * cannot list their zones (Safari before 15.4).
 */
const DEFAULT_ZONES = [code`America/New_York`, code`Europe/London`, code`Asia/Tokyo`];
const zones = [...new Set([...supportedZones(), ...DEFAULT_ZONES])];
const zoneOptions: Record<string, string> = Object.fromEntries(
  zones.map((zone) => [zone, zoneLabel(zone)]),
);
const optionalZones: Record<string, string> = { none: s.none, ...zoneOptions };

export const fields = {
  date: field.text(s.date, '2026-07-01', {
    placeholder: s.datePlaceholder,
    maxLength: 10,
    mono: true,
  }),
  time: field.text(s.time, '09:00', {
    placeholder: s.timePlaceholder,
    maxLength: 5,
    mono: true,
    help: s.timeHelp,
  }),
  from: field.select(s.from, zoneOptions, 'America/New_York'),
  to1: field.select(s.to1, zoneOptions, 'Europe/London'),
  to2: field.select(s.to2, optionalZones, 'Asia/Tokyo'),
  to3: field.select(s.to3, optionalZones, 'none'),
  workStart: field.number(s.workStart, 9, { min: 0, max: 23, step: 1, help: s.workHelp }),
  workEnd: field.number(s.workEnd, 17, { min: 1, max: 24, step: 1 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
