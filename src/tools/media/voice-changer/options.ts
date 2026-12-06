import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  voice: field.select(
    s.voice,
    {
      deep: s.deep,
      chipmunk: s.chipmunk,
      robot: s.robot,
      echo: s.echo,
      radio: s.radio,
      hall: s.hall,
    },
    'deep',
  ),
  strength: field.slider(
    s.strength,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.strengthHelp },
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24 }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Voice = Options['voice'];
