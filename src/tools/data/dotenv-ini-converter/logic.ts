import { parseJsonSource } from '@/engines/json-source';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import type { Options } from './options';
import { s } from './strings';

/** Deepest nesting accepted from JSON or YAML. Configuration is rarely more than a few levels. */
export const MAX_DEPTH = 64;
/** Most values accepted, counted after YAML aliases are expanded. */
export const MAX_VALUES = 200_000;

const loadYaml = lazyLib(() => import('js-yaml'));

type Scalar = string | number | boolean | null;
type Value = Scalar | Value[] | Settings;
export type Settings = { [key: string]: Value };
type Format = 'env' | 'ini' | 'json' | 'yaml';

export type ConfigResult = { output: string; summary: string; warnings: string[] };

/** An object with no prototype, so a key named __proto__ is an ordinary key. */
function settings(): Settings {
  return Object.create(null) as Settings;
}

function put(target: Settings, key: string, value: Value): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function has(target: Settings, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function isSettings(value: unknown): value is Settings {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Text as a number or boolean when it plainly is one; otherwise unchanged. */
export function typeValue(text: string): Scalar {
  if (/^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)) {
    const n = Number(text);
    if (Number.isFinite(n) && (!Number.isInteger(n) || Number.isSafeInteger(n))) return n;
  }
  return text;
}

type Parsed = {
  data: Settings;
  count: number;
  warnings: string[];
  comments: boolean;
};

/** Records the line a key was seen on. Appends in place: copying the list each time is quadratic. */
function noteLine(lines: Map<string, number[]>, key: string, at: number): void {
  const list = lines.get(key);
  if (list) list.push(at);
  else lines.set(key, [at]);
}

function duplicateWarning(lines: Map<string, number[]>, label: (key: string) => string): string[] {
  const repeated = [...lines.entries()].filter(([, at]) => at.length > 1);
  if (repeated.length === 0) return [];
  return [s.duplicates(repeated.map(([key, at]) => s.duplicateAt(label(key), at)).join('; '))];
}

// ── .env ────────────────────────────────────────────────────────────────────

const ENV_LINE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/;

/** The index of the quote that closes a value, skipping \" inside double quotes and backticks. */
function closingQuote(text: string, quote: string): number {
  return scanQuote(text, quote, 0).close;
}

/**
 * Looks for the closing quote from `from` on. When there is none, `resume` is where to carry on
 * once more text is appended, so a value spread over many lines is scanned only once.
 */
function scanQuote(text: string, quote: string, from: number): { close: number; resume: number } {
  let i = from;
  for (; i < text.length; i += 1) {
    if (text[i] === '\\' && quote !== "'") {
      i += 1;
      continue;
    }
    if (text[i] === quote) return { close: i, resume: i };
  }
  return { close: -1, resume: i };
}

/**
 * Reads a .env file by the rules of the dotenv library: `export` is allowed, `#` starts a comment
 * outside quotes, single quotes and backticks keep text as written, double quotes turn \n and \r
 * into line breaks, and quoted values may run over several lines.
 */
export function parseEnv(text: string): Parsed {
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const data = settings();
  const seen = new Map<string, number[]>();
  let comments = false;
  for (let i = 0; i < lines.length; i += 1) {
    const start = i + 1;
    const line = (lines[i] ?? '').trim();
    if (line === '') continue;
    if (line.startsWith('#')) {
      comments = true;
      continue;
    }
    const match = ENV_LINE.exec(line);
    if (!match) throw new ToolError(s.envBadLine(start));
    const key = match[1] ?? '';
    const rest = match[2] ?? '';
    let value: string;
    const quote = rest[0];
    if (quote === '"' || quote === "'" || quote === '`') {
      // Each line is scanned once and joined once: rescanning (or indexing into) a string that
      // grows line by line takes quadratic time on a quote left open in a large file.
      const parts = [rest.slice(1)];
      let offset = 0;
      let scan = scanQuote(parts[0] ?? '', quote, 0);
      while (scan.close < 0) {
        i += 1;
        if (i >= lines.length) throw new ToolError(s.envUnclosed(start));
        const previous = parts[parts.length - 1] ?? '';
        const chunk = `\n${lines[i] ?? ''}`;
        parts.push(chunk);
        // An escape that ended the previous line also covers this line's first character.
        scan = scanQuote(chunk, quote, scan.resume - previous.length);
        offset += previous.length;
      }
      const body = parts.join('');
      const close = offset + scan.close;
      value = body.slice(0, close);
      if (body.slice(close + 1).includes('#')) comments = true;
      if (quote === '"') value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    } else {
      const hash = rest.indexOf('#');
      if (hash >= 0) comments = true;
      value = (hash >= 0 ? rest.slice(0, hash) : rest).trim();
    }
    noteLine(seen, key, start);
    put(data, key, value);
  }
  return {
    data,
    count: seen.size,
    warnings: duplicateWarning(seen, (key) => key),
    comments,
  };
}

// ── INI ─────────────────────────────────────────────────────────────────────

function iniValue(raw: string): string {
  const text = raw.trim();
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.length >= 2) {
    const close = quote === '"' ? closingQuote(text.slice(1), '"') : text.indexOf("'", 1) - 1;
    if (close >= 0) {
      const inner = text.slice(1, close + 1);
      return quote === '"'
        ? inner.replace(/\\(["\\nrt])/g, (_, c: string) =>
            c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c,
          )
        : inner;
    }
  }
  // An inline comment needs white space before it, so a#b and URLs with # stay whole.
  return text.replace(/\s[;#].*$/, '').trim();
}

/**
 * Reads an INI file: [sections], `name = value` or `name: value`, comments starting with ; or #,
 * quoted values, and `name[] = value` lines collected into a list. Keys before the first section
 * sit at the top level. Section names are kept as written, dots included.
 */
export function parseIni(text: string, types: boolean): Parsed {
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const data = settings();
  const seen = new Map<string, number[]>();
  const sections = new Map<string, number[]>();
  let current = data;
  let section = '';
  let comments = false;
  const SEP = '\u0000';
  lines.forEach((raw, index) => {
    const line = raw.trim();
    const at = index + 1;
    if (line === '') return;
    if (line.startsWith(';') || line.startsWith('#')) {
      comments = true;
      return;
    }
    if (line.startsWith('[')) {
      const match = /^\[([^\]]*)\]\s*(?:[;#].*)?$/.exec(line);
      if (!match) throw new ToolError(s.iniBadSection(at));
      section = (match[1] ?? '').trim();
      noteLine(sections, section, at);
      const existing = has(data, section) ? data[section] : undefined;
      if (isSettings(existing)) current = existing;
      else {
        current = settings();
        put(data, section, current);
      }
      return;
    }
    const sep = line.search(/[=:]/);
    let key: string;
    let value: Scalar;
    if (sep > 0) {
      key = line.slice(0, sep).trim();
      const text = iniValue(line.slice(sep + 1).trimStart());
      value = types ? typeValue(text) : text;
    } else if (!/\s/.test(line)) {
      // A bare name, as MySQL writes skip-networking, switches something on.
      key = line;
      value = types ? true : '';
    } else {
      throw new ToolError(s.iniBadLine(at));
    }
    if (key.endsWith('[]')) {
      const name = key.slice(0, -2).trim();
      const list = has(current, name) ? current[name] : undefined;
      if (Array.isArray(list)) list.push(value);
      else put(current, name, [value]);
      seen.set(`${section}${SEP}${name}`, seen.get(`${section}${SEP}${name}`) ?? [at]);
      return;
    }
    const id = `${section}${SEP}${key}`;
    noteLine(seen, id, at);
    put(current, key, value);
  });
  const warnings = duplicateWarning(seen, (id) => {
    const [sec, key] = id.split(SEP);
    return sec ? `[${sec}] ${key ?? ''}` : (key ?? '');
  });
  const merged = [...sections.entries()]
    .filter(([, at]) => at.length > 1)
    .map(([name]) => `[${name}]`);
  if (merged.length > 0) warnings.push(s.mergedSections(merged.join(', ')));
  return { data, count: seen.size, warnings, comments };
}

// ── JSON and YAML ───────────────────────────────────────────────────────────

/** Copies parsed data into prototype-free objects, counting values and checking depth. */
function normalize(root: unknown): { data: Value; count: number } {
  let values = 0;
  let leaves = 0;
  const copy = (value: unknown, depth: number): Value => {
    values += 1;
    if (values > MAX_VALUES) throw new ToolError(s.tooMany(formatNumber(MAX_VALUES, 0)));
    if (depth > MAX_DEPTH) throw new ToolError(s.tooDeep(MAX_DEPTH));
    if (Array.isArray(value)) return value.map((item) => copy(item, depth + 1));
    if (isSettings(value)) {
      const out = settings();
      for (const key of Object.keys(value)) put(out, key, copy(value[key], depth + 1));
      return out;
    }
    leaves += 1;
    if (value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return value;
    }
    return value === null ? null : String(value);
  };
  const data = copy(root, 0);
  return { data, count: leaves };
}

function asSettings(value: Value): Settings {
  if (!isSettings(value)) throw new ToolError(s.notAnObject);
  return value;
}

function parseJson(text: string): Parsed {
  const parsed = parseJsonSource(text.replace(/^\ufeff/, ''), { maxWarnings: 50 });
  if (!parsed.ok)
    throw new ToolError(s.invalidJsonAt(parsed.error.at.line, parsed.error.at.column));
  if (parsed.stats.maxDepth > MAX_DEPTH) throw new ToolError(s.tooDeep(MAX_DEPTH));
  const { data, count } = normalize(parsed.value);
  const duplicates = parsed.warnings.filter((warning) => warning.code === 'duplicateKey');
  const warnings =
    duplicates.length > 0
      ? [
          s.duplicates(
            duplicates
              .map((d) =>
                s.duplicateAt([d.path.replace(/^\$\.?/, ''), d.text].filter(Boolean).join('.'), [
                  d.at.line,
                ]),
              )
              .join('; '),
          ),
        ]
      : [];
  return { data: asSettings(data), count, warnings, comments: false };
}

async function parseYaml(text: string): Promise<Parsed> {
  const yaml = await loadYaml();
  let loaded: unknown;
  try {
    loaded = yaml.load(text, { schema: yaml.CORE_SCHEMA, maxDepth: MAX_DEPTH });
  } catch (error) {
    const mark = (error as { mark?: { line?: number; column?: number } } | null)?.mark;
    const reason = (error as { reason?: unknown } | null)?.reason;
    const detail = typeof reason === 'string' ? reason : undefined;
    if (mark && typeof mark.line === 'number' && typeof mark.column === 'number') {
      throw new ToolError(s.invalidYamlAt(mark.line + 1, mark.column + 1), { detail });
    }
    throw new ToolError(s.invalidYaml, { detail });
  }
  if (loaded === undefined || loaded === null) throw new ToolError(s.nothing);
  const { data, count } = normalize(loaded);
  return { data: asSettings(data), count, warnings: [], comments: /(^|\s)#/m.test(text) };
}

/**
 * Guesses the format: JSON when it parses, INI when it has a [section] or a ; comment, .env when
 * a line reads NAME=value, YAML otherwise.
 */
export function detectFormat(text: string): Format {
  const t = text.replace(/^\ufeff/, '').trim();
  if ((t.startsWith('{') || t.startsWith('[')) && parseJsonSource(t, { keepValue: false }).ok) {
    return 'json';
  }
  const lines = t.split(/\r\n|\r|\n/).map((line) => line.trim());
  if (lines.some((line) => /^\[[^\]]+\]\s*(?:[;#].*)?$/.test(line) || line.startsWith(';'))) {
    return 'ini';
  }
  if (lines.some((line) => ENV_LINE.test(line))) return 'env';
  return 'yaml';
}

// ── Writers ─────────────────────────────────────────────────────────────────

function scalarText(value: Scalar): string {
  return value === null ? '' : String(value);
}

function envQuote(value: string): string {
  if (/^[A-Za-z0-9_./:@%+,=-]*$/.test(value)) return value;
  if (!value.includes('\n') && !value.includes('\r') && !value.includes("'")) return `'${value}'`;
  if (!value.includes('"') && !value.includes('\\')) {
    return `"${value.replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
  }
  if (!value.includes('`')) return `\`${value}\``;
  return `"${value.replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
}

function writeEnv(data: Settings, warnings: string[]): string {
  const lines: string[] = [];
  const renamed: string[] = [];
  let flattened = false;
  const walk = (value: Value, name: string) => {
    if (Array.isArray(value) || isSettings(value)) {
      flattened = true;
      const keys = Array.isArray(value) ? value.map((_, i) => String(i)) : Object.keys(value);
      for (const key of keys) {
        const child = Array.isArray(value) ? value[Number(key)] : value[key];
        walk(child ?? null, `${name}_${key}`);
      }
      return;
    }
    let safe = name.replace(/[^A-Za-z0-9_.-]/g, '_');
    if (!/^[A-Za-z_]/.test(safe)) safe = `_${safe}`;
    if (safe !== name) renamed.push(`${name} → ${safe}`);
    lines.push(`${safe}=${envQuote(scalarText(value))}`);
  };
  for (const key of Object.keys(data)) walk(data[key] ?? null, key);
  if (flattened) warnings.push(s.flattened);
  if (renamed.length > 0) warnings.push(s.renamed(renamed.slice(0, 10).join(', ')));
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

function iniQuote(value: Scalar): string {
  const text = scalarText(value);
  if (text === '' || (/^[^\s"';#=\\][^"';#=\\\r\n]*$/.test(text) && text.trim() === text))
    return text;
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
}

function writeIni(data: Settings, warnings: string[]): string {
  const out: string[] = [];
  let deep = false;
  const entries = (target: Settings): string[] => {
    const lines: string[] = [];
    for (const key of Object.keys(target)) {
      const value = target[key] ?? null;
      if (isSettings(value)) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          lines.push(
            `${key}[] = ${iniQuote(Array.isArray(item) || isSettings(item) ? JSON.stringify(item) : item)}`,
          );
        }
      } else lines.push(`${key} = ${iniQuote(value)}`);
    }
    return lines;
  };
  const section = (name: string, target: Settings, depth: number) => {
    if (depth > 1) deep = true;
    if (out.length > 0) out.push('');
    out.push(`[${name}]`);
    for (const line of entries(target)) out.push(line);
    for (const key of Object.keys(target)) {
      const value = target[key];
      if (isSettings(value)) section(`${name}.${key}`, value, depth + 1);
    }
  };
  // Pushed one by one: spreading a list of 100,000+ lines into push() overflows the stack.
  for (const line of entries(data)) out.push(line);
  for (const key of Object.keys(data)) {
    const value = data[key];
    if (isSettings(value)) section(key, value, 1);
  }
  if (deep) warnings.push(s.deepSections);
  return out.length > 0 ? `${out.join('\n')}\n` : '';
}

const NAMES: Record<Format, () => string> = {
  env: () => s.env,
  ini: () => s.ini,
  json: () => s.json,
  yaml: () => s.yaml,
};

export async function convertConfig(input: string, options: Options): Promise<ConfigResult> {
  const content = input
    .replace(/^﻿/, '')
    .split(/\r\n|\r|\n/)
    .some((line) => line.trim() !== '' && !/^\s*[#;]/.test(line));
  if (!content) throw new ToolError(s.nothing);
  const format = options.from === 'auto' ? detectFormat(input) : options.from;
  let parsed: Parsed;
  if (format === 'env') {
    parsed = parseEnv(input);
    if (options.types) {
      for (const key of Object.keys(parsed.data)) {
        put(parsed.data, key, typeValue(String(parsed.data[key] ?? '')));
      }
    }
  } else if (format === 'ini') parsed = parseIni(input, options.types);
  else if (format === 'json') parsed = parseJson(input);
  else parsed = await parseYaml(input);
  if (Object.keys(parsed.data).length === 0) throw new ToolError(s.nothing);

  const warnings = [...parsed.warnings];
  let output: string;
  if (options.to === 'json') output = `${JSON.stringify(parsed.data, null, 2)}\n`;
  else if (options.to === 'yaml') {
    const yaml = await loadYaml();
    output = yaml.dump(parsed.data, { indent: 2, lineWidth: -1, noRefs: true });
  } else if (options.to === 'env') output = writeEnv(parsed.data, warnings);
  else output = writeIni(parsed.data, warnings);
  if (parsed.comments) warnings.push(s.commentsDropped);

  return {
    output,
    summary: s.converted(parsed.count, NAMES[format](), NAMES[options.to]()),
    warnings,
  };
}
