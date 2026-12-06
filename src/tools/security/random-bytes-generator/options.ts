import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_BYTES, MIN_BYTES } from './limits';
import { s } from './strings';

export const fields = {
  bytes: field.number(s.size, 32, { min: MIN_BYTES, max: MAX_BYTES, step: 1, unit: s.bytes }),
  encoding: field.segmented(
    s.showAs,
    { hex: s.hex, base64: s.base64, base64url: s.base64url },
    'hex',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
