import type { Options as SucraseOptions, Transform } from 'sucrase';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import type { Options } from './options';
import { s } from './strings';

const loadSucrase = lazyLib(() => import('sucrase'));
// The parser alone, for the few questions the transform does not answer (see findProblems).
const loadParser = lazyLib(async () => {
  const [{ parse }, { TokenType }, { ContextualKeyword }] = await Promise.all([
    import('sucrase/dist/esm/parser/index.js'),
    import('sucrase/dist/esm/parser/tokenizer/types.js'),
    import('sucrase/dist/esm/parser/tokenizer/keywords.js'),
  ]);
  return { parse, TokenType, ContextualKeyword };
});
const loadPrettier = lazyLib(async () => {
  const [prettier, babel, estree] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree'),
  ]);
  return { prettier, plugins: [babel, estree] };
});

export type ConvertResult = {
  /** The JavaScript. */
  output: string;
  /** Remarks about what was left as written or could not be done. */
  notes: string[];
};

const IDENTIFIER_PATH = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;
const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:\/[\w.-]+)*$/i;
// A closing tag, a self-closing tag or a fragment: signs of JSX in a file read as .ts.
const LOOKS_LIKE_JSX = /<\/[A-Za-z]|<>|\/>/;
// <Type>value, which a TSX file reads as an element: a type name in angle brackets before a value.
const ANGLE_ASSERTION = /<([A-Za-z_$][\w$]*)(?:\[\])*>\s*[\w$('"[]/g;

/** True when the source has a <Type>value assertion with no matching closing tag. */
function hasTypeAssertion(source: string): boolean {
  // Each name is looked up once: a search per match is quadratic on a large file.
  const seen = new Set<string>();
  for (const match of source.matchAll(ANGLE_ASSERTION)) {
    const name = match[1] ?? '';
    if (seen.has(name)) continue;
    seen.add(name);
    if (!source.includes(`</${name}>`)) return true;
  }
  return false;
}

// Only these make the extra parse in findProblems worth doing.
const NEEDS_TOKENS = /@|\bnamespace\b|\bmodule\b|\benum\b/;

/** 1-based line and column of a UTF-16 offset, counting one column per character, not per code unit. */
export function lineColumnAt(source: string, offset: number): { line: number; column: number } {
  const before = source.slice(0, Math.max(0, Math.min(offset, source.length)));
  const lineStart = before.lastIndexOf('\n') + 1;
  const line = before.split('\n').length;
  return { line, column: Array.from(before.slice(lineStart)).length + 1 };
}

function sucraseOptions(options: Options): SucraseOptions {
  const transforms: Transform[] = ['typescript'];
  if (options.jsx !== 'none') transforms.push('jsx');
  if (options.modules === 'commonjs') transforms.push('imports');
  return {
    transforms,
    // Leave optional chaining, class fields and the like exactly as written: no down-levelling.
    disableESTransforms: true,
    production: true,
    keepUnusedImports: options.keepUnusedImports,
    ...(options.jsx === 'none' ? {} : { jsxRuntime: options.jsx }),
    ...(options.jsx === 'automatic' ? { jsxImportSource: options.importSource.trim() } : {}),
    ...(options.jsx === 'classic'
      ? { jsxPragma: options.pragma.trim(), jsxFragmentPragma: options.fragmentPragma.trim() }
      : {}),
  };
}

function checkJsxOptions(options: Options): void {
  if (options.jsx === 'automatic' && !PACKAGE_NAME.test(options.importSource.trim())) {
    throw new ToolError(s.badImportSource);
  }
  if (options.jsx === 'classic') {
    for (const value of [options.pragma.trim(), options.fragmentPragma.trim()]) {
      if (!IDENTIFIER_PATH.test(value)) throw new ToolError(s.badPragma(value));
    }
  }
}

function syntaxError(source: string, error: Error & { pos?: unknown }, options: Options) {
  const reason = error.message.replace(/\s*\(\d+:\d+\)\s*$/, '');
  if (typeof error.pos !== 'number') {
    return new ToolError(s.syntaxError, { detail: reason, cause: error });
  }
  const { line, column } = lineColumnAt(source, error.pos);
  let hint: string | undefined;
  if (source.charAt(error.pos) === '@') hint = s.hintParameterDecorator;
  else if (options.jsx === 'none' && LOOKS_LIKE_JSX.test(source)) hint = s.hintJsx;
  else if (options.jsx !== 'none' && hasTypeAssertion(source)) hint = s.hintTypeAssertion;
  const detail = hint
    ? `${s.atLineColumn(line, column, reason)} ${hint}`
    : s.atLineColumn(line, column, reason);
  return new ToolError(s.syntaxError, { detail, cause: error });
}

/**
 * What the transform does silently that the person must know: a namespace
 * that holds values (sucrase drops every namespace, values and all, so that
 * is refused), decorators (kept as written) and const enums (made ordinary).
 * `typesOnly(body)` converts a namespace body on its own; nothing left means
 * the body held only types.
 */
async function findProblems(
  source: string,
  options: Options,
  typesOnly: (body: string) => string,
): Promise<string[]> {
  if (!NEEDS_TOKENS.test(source)) return [];
  const { parse, TokenType, ContextualKeyword } = await loadParser();
  const { tokens } = parse(source, options.jsx !== 'none', true, false);
  const notes = new Set<string>();
  const ambient: [number, number][] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    if (token.type === TokenType.at) notes.add(s.decoratorsKept);
    if (token.type === TokenType._const && tokens[i + 1]?.type === TokenType._enum) {
      notes.add(s.constEnums);
    }
    const isNamespace =
      token.type === TokenType.name &&
      token.isType &&
      (token.contextualKeyword === ContextualKeyword._namespace ||
        token.contextualKeyword === ContextualKeyword._module) &&
      tokens[i + 1]?.type === TokenType.name;
    // declare global { … } and declare module 'name' { … }: everything inside is ambient.
    const ambientBlock =
      tokens[i - 1]?.type === TokenType._declare &&
      token.type === TokenType.name &&
      (token.contextualKeyword === ContextualKeyword._global ||
        (token.contextualKeyword === ContextualKeyword._module &&
          tokens[i + 1]?.type === TokenType.string));
    if (!isNamespace && !ambientBlock) continue;
    let open = i + 1;
    while (open < tokens.length && tokens[open]?.type !== TokenType.braceL) open++;
    let depth = 0;
    let close = open;
    for (; close < tokens.length; close++) {
      const type = tokens[close]?.type;
      if (type === TokenType.braceL || type === TokenType.dollarBraceL) depth++;
      else if (type === TokenType.braceR && --depth === 0) break;
    }
    const start = tokens[open]?.end ?? token.end;
    const end = tokens[close]?.start ?? source.length;
    const declared = tokens[i - 1]?.type === TokenType._declare;
    const inAmbient = ambient.some(([from, to]) => token.start >= from && token.start < to);
    if (declared || inAmbient || ambientBlock) {
      ambient.push([start, end]);
      continue;
    }
    let holdsValues: boolean;
    try {
      holdsValues = typesOnly(source.slice(start, end)).replace(/[\s;]/g, '') !== '';
    } catch {
      holdsValues = true;
    }
    if (holdsValues) {
      const { line, column } = lineColumnAt(source, token.start);
      throw new ToolError(s.namespaceWithValues(line, column), { detail: s.namespaceDetail });
    }
  }
  return [...notes];
}

async function reformat(code: string, source: string): Promise<string> {
  const { prettier, plugins } = await loadPrettier();
  // Prettier writes one quote style; follow the one the source uses most.
  const single = (source.match(/'/g) ?? []).length;
  const double = (source.match(/"/g) ?? []).length;
  return prettier.format(code, {
    parser: 'babel',
    plugins,
    singleQuote: single > double,
    endOfLine: 'lf',
  });
}

/**
 * Removes the types from `source` and returns JavaScript. Types are not
 * checked, and syntax newer than any particular ECMAScript version is left as
 * written. Throws a ToolError with the line and column of a syntax error.
 */
export async function convertTypeScript(
  source: string,
  options: Options,
  signal?: AbortSignal,
): Promise<ConvertResult> {
  if (source.trim() === '') return { output: '', notes: [] };
  checkJsxOptions(options);
  const { transform } = await loadSucrase();
  signal?.throwIfAborted();
  const config = sucraseOptions(options);
  let code: string;
  try {
    code = transform(source, config).code;
  } catch (error) {
    if (error instanceof Error) throw syntaxError(source, error, options);
    throw error;
  }
  const notes = await findProblems(
    source,
    options,
    (body) => transform(body, { ...config, transforms: ['typescript'] }).code,
  );
  signal?.throwIfAborted();
  if (code.replace(/[\s;]/g, '') === '') return { output: '', notes: [s.onlyTypes, ...notes] };
  if (options.layout === 'reformat') {
    try {
      code = await reformat(code, source);
    } catch {
      notes.push(s.notFormatted);
    }
  }
  return { output: code, notes };
}
