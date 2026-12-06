import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  speed: field.slider(
    s.speed,
    2,
    { min: 0.25, max: 4, step: 0.05, unit: s.times },
    { help: s.speedHelp },
  ),
  audio: field.segmented(
    s.sound,
    { 'keep-pitch': s.keepPitch, 'change-pitch': s.changePitch, drop: s.dropSound },
    'keep-pitch',
    { help: s.soundHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
