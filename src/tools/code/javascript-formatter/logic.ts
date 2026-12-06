import { formatScriptWithPrettier, type ScriptOptions } from '@/engines/prettier-format';
import type { Options } from './options';

export type { Options };

/** The tool's options in the engine's terms. */
export function scriptOptions(options: Options): ScriptOptions {
  return {
    indent: options.indent === 'tab' ? 'tab' : options.indent === '4' ? 4 : 2,
    printWidth: Number(options.printWidth),
    singleQuote: options.quotes === 'single',
    trailingComma: options.trailingComma,
    semicolons: options.semicolons,
    arrowParens: options.arrowParens,
  };
}

/** Formats JavaScript or TypeScript (JSX included) with Prettier. */
export function formatScript(
  source: string,
  options: Options,
  signal?: AbortSignal,
): Promise<string> {
  return formatScriptWithPrettier(source, options.language, scriptOptions(options), signal);
}
