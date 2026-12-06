/**
 * Collapses SQL onto as few lines as it will go.
 *
 * The text is scanned once, with the quoting and comment rules of the chosen
 * dialect, so that nothing inside a string, a quoted name or a dollar-quoted
 * body is touched. Comments are removed (optimizer hints can be kept), every
 * run of whitespace becomes one space, and the spaces next to commas,
 * semicolons and the inside of parentheses are dropped. Client commands that
 * must stand on a line of their own (GO, DELIMITER, psql's backslash
 * commands) keep their line.
 */
import { ToolError } from '@/lib/errors';
import type { Dialect } from './options';
import { s } from './strings';

type Rules = {
  backslashEscapes: boolean;
  hashComments: boolean;
  slashComments: boolean;
  dashNeedsSpace: boolean;
  nestedComments: boolean;
  brackets: boolean;
  backticks: boolean;
  dollarQuotes: boolean;
  tripleQuotes: boolean;
  oracleQ: boolean;
  goLines: boolean;
  delimiterLines: boolean;
  backslashCommands: boolean;
};

const NONE: Rules = {
  backslashEscapes: false,
  hashComments: false,
  slashComments: false,
  dashNeedsSpace: false,
  nestedComments: false,
  brackets: false,
  backticks: false,
  dollarQuotes: false,
  tripleQuotes: false,
  oracleQ: false,
  goLines: false,
  delimiterLines: false,
  backslashCommands: false,
};

const MYSQL: Rules = {
  ...NONE,
  backslashEscapes: true,
  hashComments: true,
  dashNeedsSpace: true,
  backticks: true,
  delimiterLines: true,
};

const RULES: Record<Dialect, Rules> = {
  sql: NONE,
  postgresql: { ...NONE, nestedComments: true, dollarQuotes: true, backslashCommands: true },
  mysql: MYSQL,
  mariadb: MYSQL,
  sqlite: { ...NONE, brackets: true, backticks: true },
  transactsql: { ...NONE, brackets: true, goLines: true },
  bigquery: {
    ...NONE,
    backslashEscapes: true,
    hashComments: true,
    backticks: true,
    tripleQuotes: true,
  },
  plsql: { ...NONE, oracleQ: true },
  snowflake: { ...NONE, backslashEscapes: true, dollarQuotes: true, slashComments: true },
  redshift: NONE,
  spark: { ...NONE, backslashEscapes: true, backticks: true },
  duckdb: { ...NONE, dollarQuotes: true },
  trino: NONE,
  db2: NONE,
  hive: { ...NONE, backslashEscapes: true, backticks: true },
};

const ORACLE_CLOSERS: Record<string, string> = { '[': ']', '(': ')', '{': '}', '<': '>' };

const SPACE = /[ \t\n\r\f\v]/;
const WORD = /[A-Za-z0-9_$\u0080-￿]/;

function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

function unclosedString(source: string, start: number): never {
  throw new ToolError(s.unterminatedString(lineOf(source, start)), {
    detail: s.unterminatedHint,
  });
}

/** End (exclusive) of a quoted run that starts at `start` with `quote`. */
function endOfQuoted(
  source: string,
  start: number,
  quote: string,
  close: string,
  backslash: boolean,
): number {
  let i = start + quote.length;
  while (i < source.length) {
    const ch = source[i];
    if (backslash && ch === '\\') {
      i += 2;
      continue;
    }
    if (source.startsWith(close, i)) {
      // A doubled closing quote is an escaped quote, not the end.
      if (close.length === 1 && source[i + 1] === close) {
        i += 2;
        continue;
      }
      return i + close.length;
    }
    i++;
  }
  return unclosedString(source, start);
}

function atLineStart(source: string, at: number): boolean {
  for (let i = at - 1; i >= 0; i--) {
    const ch = source[i];
    if (ch === '\n') return true;
    if (ch !== ' ' && ch !== '\t' && ch !== '\r') return false;
  }
  return true;
}

function endOfLine(source: string, at: number): number {
  const next = source.indexOf('\n', at);
  return next === -1 ? source.length : next;
}

/** True where removing the space between `before` and `after` cannot change the meaning. */
function spaceDroppable(before: string, after: string): boolean {
  return (
    before === ',' ||
    before === '(' ||
    before === ';' ||
    after === ',' ||
    after === ')' ||
    after === ';'
  );
}

export function minifySql(source: string, dialect: Dialect, keepHints: boolean): string {
  const rules = RULES[dialect];
  // Output is collected in pieces, with the last two characters tracked
  // separately: reading the end of a long concatenated string is not cheap.
  const parts: string[] = [];
  let last = '';
  let prev = '';
  let pendingSpace = false;

  const write = (text: string) => {
    if (text === '') return;
    parts.push(text);
    prev = text.length >= 2 ? (text[text.length - 2] ?? '') : last;
    last = text[text.length - 1] ?? '';
  };
  const emit = (chunk: string) => {
    if (pendingSpace && last !== '' && last !== '\n' && !spaceDroppable(last, chunk[0] ?? '')) {
      write(' ');
    }
    pendingSpace = false;
    write(chunk);
  };
  const ownLine = (line: string) => {
    if (last !== '' && last !== '\n') write('\n');
    write(`${line.trim()}\n`);
    pendingSpace = false;
  };

  // True when the character at hand cannot be the continuation of a name.
  const startsToken = () => pendingSpace || !WORD.test(last);

  let i = 0;
  while (i < source.length) {
    const ch = source[i] ?? '';
    const next = source[i + 1] ?? '';

    if (SPACE.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }

    if (atLineStart(source, i)) {
      const lineEnd = endOfLine(source, i);
      const line = source.slice(i, lineEnd);
      if (
        (rules.goLines && /^go(\s+\d+)?\s*$/i.test(line)) ||
        (rules.delimiterLines && /^delimiter\s/i.test(line)) ||
        (rules.backslashCommands && ch === '\\')
      ) {
        ownLine(line);
        i = lineEnd;
        continue;
      }
    }

    // Line comments.
    if (
      (ch === '-' && next === '-' && (!rules.dashNeedsSpace || SPACE.test(source[i + 2] ?? ' '))) ||
      (ch === '#' && rules.hashComments) ||
      (ch === '/' && next === '/' && rules.slashComments)
    ) {
      i = endOfLine(source, i);
      pendingSpace = true;
      continue;
    }

    // Block comments, nested where the dialect allows it.
    if (ch === '/' && next === '*') {
      let depth = 1;
      let j = i + 2;
      while (j < source.length && depth > 0) {
        if (source.startsWith('*/', j)) {
          depth--;
          j += 2;
        } else if (rules.nestedComments && source.startsWith('/*', j)) {
          depth++;
          j += 2;
        } else {
          j++;
        }
      }
      if (depth > 0) {
        throw new ToolError(s.unterminatedComment(lineOf(source, i)), {
          detail: s.unterminatedHint,
        });
      }
      const third = source[i + 2];
      if (keepHints && (third === '+' || third === '!')) emit(source.slice(i, j));
      else pendingSpace = true;
      i = j;
      continue;
    }

    // Oracle alternative quoting: q'[ ... ]', with any delimiter character.
    if (rules.oracleQ && (ch === 'q' || ch === 'Q') && next === "'" && startsToken()) {
      const open = source[i + 2] ?? '';
      const close = `${ORACLE_CLOSERS[open] ?? open}'`;
      const end = source.indexOf(close, i + 3);
      if (open === '' || end === -1) unclosedString(source, i);
      emit(source.slice(i, end + 2));
      i = end + 2;
      continue;
    }

    if (ch === "'" || ch === '"') {
      if (rules.tripleQuotes && source.startsWith(ch.repeat(3), i)) {
        const end = endOfQuoted(source, i, ch.repeat(3), ch.repeat(3), true);
        emit(source.slice(i, end));
        i = end;
        continue;
      }
      // PostgreSQL's E'...' strings take backslash escapes.
      const escaped =
        rules.backslashEscapes ||
        (dialect === 'postgresql' &&
          ch === "'" &&
          !pendingSpace &&
          (last === 'e' || last === 'E') &&
          !WORD.test(prev));
      const end = endOfQuoted(source, i, ch, ch, escaped);
      emit(source.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '`' && rules.backticks) {
      const end = endOfQuoted(source, i, '`', '`', false);
      emit(source.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '[' && rules.brackets) {
      const end = endOfQuoted(source, i, '[', ']', false);
      emit(source.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '$' && rules.dollarQuotes && startsToken()) {
      const tag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(source.slice(i, i + 64))?.[0];
      if (tag) {
        const end = source.indexOf(tag, i + tag.length);
        if (end === -1) unclosedString(source, i);
        emit(source.slice(i, end + tag.length));
        i = end + tag.length;
        continue;
      }
    }

    // Anything else: copy a run of ordinary characters at once.
    let j = i + 1;
    if (WORD.test(ch)) while (j < source.length && WORD.test(source[j] ?? '')) j++;
    emit(source.slice(i, j));
    i = j;
  }
  return parts.join('').replace(/[ \n]+$/, '');
}
