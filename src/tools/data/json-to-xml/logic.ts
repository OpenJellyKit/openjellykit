import { parseJsonSource } from '@/engines/json-source';
import { isXmlName, jsonToXml, type JsonToXmlOptions } from '@/engines/xml-json';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Conversion = { output: string; summary: string; warnings: string[] };

const INDENT: Record<Options['indent'], JsonToXmlOptions['indent']> = {
  '2': '  ',
  '4': '    ',
  tab: '\t',
  none: '',
};

export function convert(input: string, options: Options): Conversion {
  const parsed = parseJsonSource(input);
  if (!parsed.ok) {
    throw new ToolError(s.invalidJson, {
      detail: s.position(parsed.error.at.line, parsed.error.at.column),
    });
  }
  if (options.textKey === '') throw new ToolError(s.emptyTextKey);
  if (!isXmlName(options.itemName)) throw new ToolError(s.badItemName(options.itemName));
  const result = jsonToXml(parsed.value, {
    root: options.root.trim(),
    unwrap: options.unwrap,
    prefix: options.prefix,
    textKey: options.textKey,
    itemName: options.itemName,
    indent: INDENT[options.indent],
    declaration: options.declaration,
  });
  const warnings: string[] = [];
  if (result.renamed > 0) warnings.push(s.renamed(result.renamed));
  if (result.replacedCharacters > 0) warnings.push(s.replaced(result.replacedCharacters));
  const unsafe = parsed.warningCounts.unsafeInteger + parsed.warningCounts.numberOverflow;
  if (unsafe > 0) warnings.push(s.unsafeNumbers(unsafe));
  return { output: result.xml, summary: s.summary(result.elements), warnings };
}
