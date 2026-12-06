import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  distance: field.number(s.distance, 250, { min: 0, max: 1_000_000 }),
  distanceUnit: field.segmented(s.distanceUnit, { km: s.kilometres, mi: s.miles }, 'km'),
  roundTrip: field.toggle(s.roundTrip, false, { help: s.roundTripHelp }),
  economyUnit: field.select(
    s.economyUnit,
    { l100: s.litresPer100, 'mpg-us': s.mpgUs, 'mpg-uk': s.mpgUk, kml: s.kmPerLitre },
    'l100',
  ),
  economy: field.number(s.economy, 6.5, { min: 0, max: 1000, help: s.economyHelp }),
  price: field.number(s.price, 1.75, { min: 0, max: 100_000, help: s.priceHelp }),
  priceUnit: field.segmented(
    s.priceUnit,
    { litre: s.perLitre, 'us-gal': s.perUsGallon, 'uk-gal': s.perUkGallon },
    'litre',
  ),
  people: field.number(s.people, 1, { min: 1, max: 1000, step: 1 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
