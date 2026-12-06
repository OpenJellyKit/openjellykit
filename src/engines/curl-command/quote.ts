function hex2(codePoint: number): string {
  return codePoint.toString(16).padStart(2, '0');
}

function isControl(codePoint: number): boolean {
  return codePoint < 0x20 || codePoint === 0x7f;
}

const COMMON_ESCAPES: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/** A single-quoted string literal that is valid in both JavaScript and Python 3. */
export function quoteJs(value: string): string {
  let out = "'";
  for (const char of value) {
    const codePoint = char.codePointAt(0) as number;
    if (char === '\\' || char === "'") out += `\\${char}`;
    else if (COMMON_ESCAPES[char]) out += COMMON_ESCAPES[char];
    else if (isControl(codePoint)) out += `\\x${hex2(codePoint)}`;
    else if (codePoint === 0x2028 || codePoint === 0x2029) out += `\\u${codePoint.toString(16)}`;
    else out += char;
  }
  return `${out}'`;
}

/** A Go interpreted string literal. Go source is UTF-8, so other text stays as it is. */
export function quoteGo(value: string): string {
  let out = '"';
  for (const char of value) {
    const codePoint = char.codePointAt(0) as number;
    if (char === '\\' || char === '"') out += `\\${char}`;
    else if (COMMON_ESCAPES[char]) out += COMMON_ESCAPES[char];
    else if (isControl(codePoint)) out += `\\x${hex2(codePoint)}`;
    else out += char;
  }
  return `${out}"`;
}

/**
 * A PHP string literal: single-quoted (only \ and ' escaped) unless the value
 * holds control characters, which only a double-quoted string can spell out.
 */
export function quotePhp(value: string): string {
  if (![...value].some((char) => isControl(char.codePointAt(0) as number))) {
    return `'${value.replace(/[\\']/g, (char) => `\\${char}`)}'`;
  }
  let out = '"';
  for (const char of value) {
    const codePoint = char.codePointAt(0) as number;
    if (char === '\\' || char === '"' || char === '$') out += `\\${char}`;
    else if (COMMON_ESCAPES[char]) out += COMMON_ESCAPES[char];
    else if (isControl(codePoint)) out += `\\x${hex2(codePoint)}`;
    else out += char;
  }
  return `${out}"`;
}

const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

/**
 * One word for a POSIX shell (sh, bash, zsh). Single quotes keep everything
 * literal, including newlines, $ and backslashes; a single quote inside is
 * written as '\'' (close, escaped quote, reopen).
 */
export function quoteShell(value: string): string {
  if (SHELL_SAFE.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
