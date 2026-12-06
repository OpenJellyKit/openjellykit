import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_LEVEL_DB, MIN_LEVEL_DB } from './logic';
import { s } from './strings';

export const fields = {
  level: field.slider(
    s.level,
    -24,
    { min: MIN_LEVEL_DB, max: MAX_LEVEL_DB, step: 1, unit: s.dbfs },
    { help: s.levelHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
