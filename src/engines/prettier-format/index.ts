/**
 * Prettier engine: formats CSS and HTML (with the CSS and JavaScript inside it),
 * and JavaScript or TypeScript (with JSX), through Prettier's standalone build.
 *
 * Used by the CSS, HTML and JavaScript formatters, and meant for any later formatter that
 * Prettier covers. Prettier and its plugins are loaded on the first call and
 * shared by every caller after that, so a page pays for them only when it
 * formats something.
 */
import type { Options as PrettierFormatOptions } from 'prettier';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { s } from './strings';

export type PrettierLanguage = 'css' | 'html';

export type PrettierOptions = {
  /** Spaces per level, or 'tab' for one tab per level. */
  indent: 2 | 4 | 'tab';
  /** The line length Prettier tries to keep to. Default 80. */
  printWidth?: number;
  /** HTML only: put every attribute of a tag that does not fit on one line on its own line. */
  singleAttributePerLine?: boolean;
};

type Plugin = NonNullable<PrettierFormatOptions['plugins']>[number];

function pluginOf(module: unknown): Plugin {
  const candidate = module as { default?: Plugin };
  return (candidate.default ?? module) as Plugin;
}

const loadCore = lazyLib(() => import('prettier/standalone'));
const loadCss = lazyLib(async () => [pluginOf(await import('prettier/plugins/postcss'))]);
// HTML pulls in the CSS and JavaScript printers too, so that <style> and
// <script> blocks are formatted rather than left as they were.
const loadHtml = lazyLib(async () => {
  const [html, postcss, babel, estree] = await Promise.all([
    import('prettier/plugins/html'),
    import('prettier/plugins/postcss'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
  ]);
  return [pluginOf(html), pluginOf(postcss), pluginOf(babel), pluginOf(estree)];
});

// JavaScript and TypeScript share the estree printer; TypeScript has its own, larger parser.
const loadJavaScript = lazyLib(async () => {
  const [babel, estree] = await Promise.all([
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
  ]);
  return [pluginOf(babel), pluginOf(estree)];
});
const loadTypeScript = lazyLib(async () => {
  const [typescript, estree] = await Promise.all([
    import('prettier/plugins/typescript'),
    import('prettier/plugins/estree'),
  ]);
  return [pluginOf(typescript), pluginOf(estree)];
});

type PrettierSyntaxError = {
  loc?: { start?: { line?: number; column?: number } };
  message?: string;
};

/** The first line of a parser message, without the "CssSyntaxError:" prefix or the "(1:3)" suffix. */
function reasonOf(error: PrettierSyntaxError): string {
  const first = (error.message ?? '').split('\n')[0] ?? '';
  return first
    .replace(/^\w*SyntaxError:\s*/, '')
    .replace(/\s*\(\d+:\d+\)\s*$/, '')
    .replace(/\s*For more info see \S+/, '')
    .trim();
}

/**
 * Formats `source` as `language`. Throws a ToolError naming the line and column
 * when the source cannot be parsed. Empty or whitespace-only input gives ''.
 */
export async function formatWithPrettier(
  source: string,
  language: PrettierLanguage,
  options: PrettierOptions,
  signal?: AbortSignal,
): Promise<string> {
  if (source.trim() === '') return '';
  const [prettier, plugins] = await Promise.all([
    loadCore(),
    language === 'css' ? loadCss() : loadHtml(),
  ]);
  signal?.throwIfAborted();
  try {
    return await prettier.format(source, {
      parser: language,
      plugins,
      useTabs: options.indent === 'tab',
      tabWidth: options.indent === 'tab' ? 2 : options.indent,
      printWidth: options.printWidth ?? 80,
      singleAttributePerLine: options.singleAttributePerLine ?? false,
      endOfLine: 'lf',
    });
  } catch (error) {
    const syntax = error as PrettierSyntaxError;
    const line = syntax.loc?.start?.line;
    const column = syntax.loc?.start?.column;
    const message = language === 'css' ? s.cssInvalid : s.htmlInvalid;
    if (typeof line === 'number' && typeof column === 'number') {
      throw new ToolError(message, {
        detail: s.atLineColumn(line, column, reasonOf(syntax)),
        cause: error,
      });
    }
    throw new ToolError(message, { detail: reasonOf(syntax) || undefined, cause: error });
  }
}

/** JavaScript (with JSX) or TypeScript (with TSX). */
export type ScriptLanguage = 'javascript' | 'typescript';

export type ScriptOptions = {
  /** Spaces per level, or 'tab' for one tab per level. */
  indent: 2 | 4 | 'tab';
  /** The line length Prettier tries to keep to. Default 80. */
  printWidth?: number;
  /** End statements with semicolons. Default true. */
  semicolons?: boolean;
  /** Prefer single quotes for strings (JSX attributes keep double quotes). Default false. */
  singleQuote?: boolean;
  /** Trailing commas wherever valid ('all'), where ES5 allows them, or never. Default 'all'. */
  trailingComma?: 'all' | 'es5' | 'none';
  /** Wrap a sole arrow function parameter in parentheses. Default true. */
  arrowParens?: boolean;
  /** Spaces inside object braces: { a } rather than {a}. Default true. */
  bracketSpacing?: boolean;
};

/**
 * Formats `source` as JavaScript or TypeScript. JSX is read in either. Throws
 * a ToolError naming the line and column when the source cannot be parsed.
 * Empty or whitespace-only input gives ''.
 */
export async function formatScriptWithPrettier(
  source: string,
  language: ScriptLanguage,
  options: ScriptOptions,
  signal?: AbortSignal,
): Promise<string> {
  if (source.trim() === '') return '';
  const [prettier, plugins] = await Promise.all([
    loadCore(),
    language === 'typescript' ? loadTypeScript() : loadJavaScript(),
  ]);
  signal?.throwIfAborted();
  try {
    return await prettier.format(source, {
      parser: language === 'typescript' ? 'typescript' : 'babel',
      plugins,
      useTabs: options.indent === 'tab',
      tabWidth: options.indent === 'tab' ? 2 : options.indent,
      printWidth: options.printWidth ?? 80,
      semi: options.semicolons ?? true,
      singleQuote: options.singleQuote ?? false,
      trailingComma: options.trailingComma ?? 'all',
      arrowParens: (options.arrowParens ?? true) ? 'always' : 'avoid',
      bracketSpacing: options.bracketSpacing ?? true,
      endOfLine: 'lf',
    });
  } catch (error) {
    const syntax = error as PrettierSyntaxError;
    const line = syntax.loc?.start?.line;
    const column = syntax.loc?.start?.column;
    const message = language === 'typescript' ? s.typescriptInvalid : s.javascriptInvalid;
    if (typeof line === 'number' && typeof column === 'number') {
      throw new ToolError(message, {
        detail: s.atLineColumn(line, column, reasonOf(syntax)),
        cause: error,
      });
    }
    throw new ToolError(message, { detail: reasonOf(syntax) || undefined, cause: error });
  }
}
