import { toPlainText } from '@/engines/unicode-text-styles';
import type { Options } from './options';
import { s } from './strings';

/** Plain letters for styled ones, with a remark saying how many were converted. */
export function convertToPlain(input: string, options: Options) {
  const result = toPlainText(input, options);
  return {
    output: result.text,
    notice: result.converted
      ? { tone: 'ok' as const, text: s.converted(result.converted) }
      : { tone: 'info' as const, text: s.nothingConverted },
  };
}
