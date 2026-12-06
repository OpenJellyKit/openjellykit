import { supportedZones, zoneLabel } from '@/engines/time-zones';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const zoneOptions: Record<string, string> = {
  local: s.viewerLocal,
  ...Object.fromEntries(supportedZones().map((zone) => [zone, zoneLabel(zone)])),
};

export const fields = {
  name: field.text(s.name, s.defaultName, { placeholder: s.namePlaceholder, maxLength: 80 }),
  date: field.text(s.date, '2027-01-01', {
    placeholder: s.datePlaceholder,
    maxLength: 10,
    mono: true,
  }),
  time: field.text(s.time, '00:00', {
    placeholder: s.timePlaceholder,
    maxLength: 5,
    mono: true,
    help: s.timeHelp,
  }),
  zone: field.select(s.zone, zoneOptions, 'local', { help: s.zoneHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
