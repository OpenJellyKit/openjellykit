import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MODE_LABELS = {
  inspect: s.modeInspect,
  create: s.modeCreate,
} as const;

export type ToolMode = keyof typeof MODE_LABELS;

export const EXPORT_LABELS = {
  csv: s.exportCsv,
  json: s.exportJson,
  ics: s.exportIcs,
} as const;

export type ExportFormat = keyof typeof EXPORT_LABELS;

export const TIMEZONE_LABELS = {
  UTC: s.tzUtc,
  FLOATING: s.tzFloating,
  'America/New_York': s.tzNewYork,
  'America/Chicago': s.tzChicago,
  'America/Denver': s.tzDenver,
  'America/Los_Angeles': s.tzLosAngeles,
  'Europe/London': s.tzLondon,
  'Europe/Berlin': s.tzBerlin,
  'Asia/Tokyo': s.tzTokyo,
  'Australia/Sydney': s.tzSydney,
} as const;

export type TimezoneChoice = keyof typeof TIMEZONE_LABELS;

export const REPEAT_LABELS = {
  NONE: s.repeatNone,
  DAILY: s.repeatDaily,
  WEEKLY: s.repeatWeekly,
  MONTHLY: s.repeatMonthly,
  YEARLY: s.repeatYearly,
} as const;

export type RepeatChoice = keyof typeof REPEAT_LABELS;

export const REMINDER_LABELS = {
  NONE: s.reminderNone,
  '-PT10M': s.reminder10m,
  '-PT15M': s.reminder15m,
  '-PT30M': s.reminder30m,
  '-PT1H': s.reminder1h,
  '-P1D': s.reminder1d,
} as const;

export type ReminderChoice = keyof typeof REMINDER_LABELS;

export const fields = {
  mode: field.select(s.modeLabel, MODE_LABELS, 'inspect'),
  exportFormat: field.select(s.exportFormatLabel, EXPORT_LABELS, 'csv'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
