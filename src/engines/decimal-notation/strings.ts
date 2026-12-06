import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/decimal-notation', {
  empty: 'Enter a number.',
  notANumber: (text: string) => `“${text}” is not a number this tool can read.`,
  forms:
    'Write it as a plain decimal (0.00450), in E notation (4.5e-3) or as a power of ten (4.5 × 10^-3 or 4.5 × 10⁻³).',
  tooLong: (max: number) => `Keep the number under ${max} characters.`,
  exponentTooLarge: (max: string) => `The power of ten must be between -${max} and ${max}.`,
});
