import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/* eslint-disable toolbox/no-hardcoded-strings -- IANA zone identifiers are data, spelled as the standard spells them. */
const ZONES = {
  local: s.thisDevice,
  UTC: 'UTC',
  'America/Los_Angeles': 'America/Los_Angeles',
  'America/Denver': 'America/Denver',
  'America/Chicago': 'America/Chicago',
  'America/New_York': 'America/New_York',
  'America/Toronto': 'America/Toronto',
  'America/Mexico_City': 'America/Mexico_City',
  'America/Bogota': 'America/Bogota',
  'America/Sao_Paulo': 'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'Europe/London': 'Europe/London',
  'Europe/Dublin': 'Europe/Dublin',
  'Europe/Lisbon': 'Europe/Lisbon',
  'Europe/Paris': 'Europe/Paris',
  'Europe/Berlin': 'Europe/Berlin',
  'Europe/Madrid': 'Europe/Madrid',
  'Europe/Amsterdam': 'Europe/Amsterdam',
  'Europe/Stockholm': 'Europe/Stockholm',
  'Europe/Warsaw': 'Europe/Warsaw',
  'Europe/Athens': 'Europe/Athens',
  'Europe/Istanbul': 'Europe/Istanbul',
  'Europe/Moscow': 'Europe/Moscow',
  'Africa/Lagos': 'Africa/Lagos',
  'Africa/Cairo': 'Africa/Cairo',
  'Africa/Johannesburg': 'Africa/Johannesburg',
  'Africa/Nairobi': 'Africa/Nairobi',
  'Asia/Dubai': 'Asia/Dubai',
  'Asia/Karachi': 'Asia/Karachi',
  'Asia/Kolkata': 'Asia/Kolkata',
  'Asia/Dhaka': 'Asia/Dhaka',
  'Asia/Bangkok': 'Asia/Bangkok',
  'Asia/Jakarta': 'Asia/Jakarta',
  'Asia/Singapore': 'Asia/Singapore',
  'Asia/Shanghai': 'Asia/Shanghai',
  'Asia/Hong_Kong': 'Asia/Hong_Kong',
  'Asia/Seoul': 'Asia/Seoul',
  'Asia/Tokyo': 'Asia/Tokyo',
  'Australia/Perth': 'Australia/Perth',
  'Australia/Adelaide': 'Australia/Adelaide',
  'Australia/Sydney': 'Australia/Sydney',
  'Pacific/Auckland': 'Pacific/Auckland',
  'Pacific/Honolulu': 'Pacific/Honolulu',
} as const;
/* eslint-enable toolbox/no-hardcoded-strings */

export const ZONE_IDS = Object.keys(ZONES) as (keyof typeof ZONES)[];

export const fields = {
  expression: field.text(s.expression, '', {
    mono: true,
    maxLength: 200,
    placeholder: s.expressionPlaceholder,
    help: s.expressionHelp,
  }),
  zone: field.select(s.timeZone, ZONES, 'local'),
  count: field.number(s.count, 10, { min: 1, max: 50, step: 1 }),
  use24: field.toggle(s.use24, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
