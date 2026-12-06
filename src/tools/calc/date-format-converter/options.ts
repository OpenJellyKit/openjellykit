import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  value: field.text(s.value, '2026-03-14T09:30:00Z', {
    mono: true,
    placeholder: s.valuePlaceholder,
    help: s.valueHelp,
    maxLength: 64,
  }),
  readAs: field.segmented(s.readAs, { local: s.local, utc: s.utc }, 'local'),
  showIn: field.segmented(s.showIn, { local: s.local, utc: s.utc }, 'local'),
  locale: field.select(
    s.locale,
    {
      browser: s.browserLocale,
      'en-US': s.enUS,
      'en-GB': s.enGB,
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
    },
    'browser',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
