import { xmlToJson } from '@/engines/xml-json';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Conversion = { output: string; summary: string; warnings: string[] };

export function convert(input: string, options: Options): Conversion {
  if (options.textKey === '') throw new ToolError(s.emptyTextKey);
  const result = xmlToJson(input, {
    attributes: options.attributes,
    prefix: options.prefix,
    textKey: options.textKey,
    text: options.text,
    arrays: options.arrays,
    detectTypes: options.detectTypes,
    trim: options.trim,
  });
  const indent = options.indent === 'min' ? undefined : Number(options.indent);
  const output = JSON.stringify(result.value, null, indent);
  const warnings = result.customEntities > 0 ? [s.customEntities(result.customEntities)] : [];
  return { output, summary: s.summary(result.elements), warnings };
}
