import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const LANGUAGES = {
  'en-US': s.enUS,
  'de-DE': s.deDE,
  'fr-FR': s.frFR,
  'es-ES': s.esES,
  'it-IT': s.itIT,
  'pt-BR': s.ptBR,
  'nl-NL': s.nlNL,
  'sv-SE': s.svSE,
  'pl-PL': s.plPL,
  'ru-RU': s.ruRU,
  'tr-TR': s.trTR,
  'ar-EG': s.arEG,
  'hi-IN': s.hiIN,
  'ja-JP': s.jaJP,
  'zh-CN': s.zhCN,
  'ko-KR': s.koKR,
} as const;

export const fields = {
  target: field.text(s.target, '2026-01-01 00:00', {
    mono: true,
    placeholder: s.targetPlaceholder,
    help: s.targetHelp,
    maxLength: 64,
  }),
  base: field.text(s.base, '', {
    mono: true,
    placeholder: s.basePlaceholder,
    help: s.baseHelp,
    maxLength: 64,
  }),
  readAs: field.segmented(s.readAs, { local: s.local, utc: s.utc }, 'local'),
  unit: field.select(
    s.unit,
    {
      auto: s.auto,
      second: s.seconds,
      minute: s.minutes,
      hour: s.hours,
      day: s.days,
      week: s.weeks,
      month: s.months,
      year: s.years,
    },
    'auto',
  ),
  numeric: field.segmented(s.numeric, { auto: s.numericAuto, always: s.numericAlways }, 'auto'),
  style: field.segmented(s.style, { long: s.long, short: s.short, narrow: s.narrow }, 'long'),
  locale: field.select(s.locale, { browser: s.browserLocale, ...LANGUAGES }, 'browser'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
