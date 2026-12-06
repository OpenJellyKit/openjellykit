import { encodeText } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * A Jupyter notebook (nbformat 4, and the older 3) read into plain data: the
 * cells in order and, for each code cell, the one stored output of each
 * result that a page can show safely. Nothing in the notebook is run.
 */
export type Output =
  | { kind: 'stream'; name: 'stdout' | 'stderr'; text: string; truncated: boolean }
  | { kind: 'text'; text: string; truncated: boolean }
  | { kind: 'image'; dataUrl: string; mime: string }
  | { kind: 'html'; html: string }
  | { kind: 'markdown'; source: string }
  | { kind: 'error'; name: string; value: string; traceback: string }
  /** A result that only exists as script or widget state, which this viewer does not run. */
  | { kind: 'unshown'; mime: string };

export type Cell =
  | { kind: 'markdown'; source: string }
  | { kind: 'code'; source: string; count: number | null; outputs: Output[] }
  | { kind: 'raw'; source: string };

export type Notebook = {
  format: string;
  language: string | null;
  kernel: string | null;
  extension: string;
  cells: Cell[];
};

/** One output's text is cut here; a print loop can store megabytes. */
export const MAX_OUTPUT_CHARS = 100_000;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };

function isObj(value: Json | undefined): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function own(object: Obj, key: string): Json | undefined {
  return Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
}

/** nbformat stores multi-line strings either whole or as a list of lines. */
export function joinText(value: Json | undefined): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value))
    return value.map((line) => (typeof line === 'string' ? line : '')).join('');
  return '';
}

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

/** Terminal colour codes, which tracebacks are full of, removed. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

function cut(text: string): { text: string; truncated: boolean } {
  if (text.length <= MAX_OUTPUT_CHARS) return { text, truncated: false };
  return { text: text.slice(0, MAX_OUTPUT_CHARS), truncated: true };
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function imageUrl(mime: string, value: Json | undefined): string | null {
  const data = joinText(value);
  if (mime === 'image/svg+xml') {
    // Shown through <img>, where an SVG cannot run scripts or load anything.
    return data.trim() ? code`data:image/svg+xml;base64,${encodeText(data)}` : null;
  }
  const compact = data.replace(/\s+/g, '');
  if (!compact || !BASE64.test(compact)) return null;
  return code`data:${mime};base64,${compact}`;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'];

/** The richest representation of a result that can be shown without running anything. */
export function pickRepresentation(bundle: Obj): Output | null {
  for (const mime of IMAGE_TYPES) {
    const value = own(bundle, mime);
    if (value === undefined) continue;
    const dataUrl = imageUrl(mime, value);
    if (dataUrl) return { kind: 'image', dataUrl, mime };
  }
  const html = own(bundle, 'text/html');
  if (html !== undefined) return { kind: 'html', html: joinText(html) };
  const markdown = own(bundle, 'text/markdown');
  if (markdown !== undefined) return { kind: 'markdown', source: joinText(markdown) };
  for (const mime of ['text/latex', 'text/plain']) {
    const value = own(bundle, mime);
    if (value !== undefined) return { kind: 'text', ...cut(joinText(value)) };
  }
  const json = own(bundle, 'application/json');
  if (json !== undefined) return { kind: 'text', ...cut(JSON.stringify(json, null, 2)) };
  const first = Object.keys(bundle)[0];
  return first ? { kind: 'unshown', mime: first } : null;
}

/** nbformat 3 named representations by short keys. */
const V3_KEYS: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  html: 'text/html',
  markdown: 'text/markdown',
  latex: 'text/latex',
  json: 'application/json',
  javascript: 'application/javascript',
  text: code`text/plain`,
};

function readOutput(raw: Json, v3: boolean): Output | null {
  if (!isObj(raw)) return null;
  const type = own(raw, 'output_type');
  if (type === 'stream') {
    const name = (own(raw, 'name') ?? own(raw, 'stream')) === 'stderr' ? 'stderr' : 'stdout';
    return { kind: 'stream', name, ...cut(stripAnsi(joinText(own(raw, 'text')))) };
  }
  if (type === 'error' || type === 'pyerr') {
    const traceback = own(raw, 'traceback');
    return {
      kind: 'error',
      name: joinText(own(raw, 'ename')),
      value: joinText(own(raw, 'evalue')),
      traceback: stripAnsi(
        Array.isArray(traceback) ? traceback.map((line) => joinText(line)).join('\n') : '',
      ),
    };
  }
  if (type === 'execute_result' || type === 'display_data' || type === 'pyout') {
    let bundle: Obj = {};
    const data = own(raw, 'data');
    if (isObj(data)) bundle = data;
    else if (v3) {
      for (const [key, mime] of Object.entries(V3_KEYS)) {
        const value = own(raw, key);
        if (value !== undefined) bundle[mime] = value;
      }
    }
    return pickRepresentation(bundle);
  }
  return null;
}

/** Markdown with `attachment:name` image links pointed at the attached images. */
function withAttachments(source: string, attachments: Json | undefined): string {
  if (!isObj(attachments)) return source;
  let out = source;
  for (const [name, bundle] of Object.entries(attachments)) {
    if (!isObj(bundle)) continue;
    const image = IMAGE_TYPES.map((mime) => imageUrl(mime, own(bundle, mime))).find(Boolean);
    if (image) out = out.split(code`attachment:${name}`).join(image);
  }
  return out;
}

function readCell(raw: Json, v3: boolean): Cell | null {
  if (!isObj(raw)) return null;
  const type = own(raw, 'cell_type');
  const source = joinText(own(raw, v3 && type === 'code' ? 'input' : 'source'));
  if (type === 'markdown') {
    return { kind: 'markdown', source: withAttachments(source, own(raw, 'attachments')) };
  }
  if (type === 'heading') {
    const level = Math.min(6, Math.max(1, Number(own(raw, 'level')) || 1));
    return { kind: 'markdown', source: `${'#'.repeat(level)} ${source}` };
  }
  if (type === 'code') {
    const count = own(raw, v3 ? 'prompt_number' : 'execution_count');
    const outputs = own(raw, 'outputs');
    return {
      kind: 'code',
      source,
      count: typeof count === 'number' ? count : null,
      outputs: Array.isArray(outputs)
        ? outputs
            .map((item) => readOutput(item, v3))
            .filter((item): item is Output => item !== null)
        : [],
    };
  }
  if (type === 'raw') return { kind: 'raw', source };
  return null;
}

const EXTENSIONS: Record<string, string> = {
  python: code`.py`,
  r: code`.r`,
  julia: code`.jl`,
  scala: code`.scala`,
  javascript: code`.js`,
  typescript: code`.ts`,
  'c++': code`.cpp`,
  java: code`.java`,
  ruby: code`.rb`,
  sql: code`.sql`,
};

export function parseNotebook(text: string): Notebook {
  if (!text.trim()) throw new ToolError(s.empty);
  let root: Json;
  try {
    root = JSON.parse(text) as Json;
  } catch {
    throw new ToolError(s.notJson);
  }
  if (!isObj(root)) throw new ToolError(s.notNotebook);
  const major = own(root, 'nbformat');
  const minor = own(root, 'nbformat_minor');
  let rawCells: Json | undefined = own(root, 'cells');
  let v3 = false;
  if (!Array.isArray(rawCells)) {
    const worksheets = own(root, 'worksheets');
    const first = Array.isArray(worksheets) ? worksheets[0] : undefined;
    if (isObj(first) && Array.isArray(own(first, 'cells'))) {
      rawCells = own(first, 'cells');
      v3 = true;
    }
  }
  if (!Array.isArray(rawCells)) throw new ToolError(s.notNotebook);

  const metadata = own(root, 'metadata');
  const meta = isObj(metadata) ? metadata : {};
  const languageInfo = own(meta, 'language_info');
  const kernelspec = own(meta, 'kernelspec');
  const language =
    (isObj(languageInfo) && typeof own(languageInfo, 'name') === 'string'
      ? (own(languageInfo, 'name') as string)
      : null) ??
    (isObj(kernelspec) && typeof own(kernelspec, 'language') === 'string'
      ? (own(kernelspec, 'language') as string)
      : null) ??
    (typeof own(meta, 'language') === 'string' ? (own(meta, 'language') as string) : null);
  const kernel =
    isObj(kernelspec) && typeof own(kernelspec, 'display_name') === 'string'
      ? (own(kernelspec, 'display_name') as string)
      : null;
  const declaredExtension =
    isObj(languageInfo) && typeof own(languageInfo, 'file_extension') === 'string'
      ? (own(languageInfo, 'file_extension') as string)
      : null;
  const extension =
    declaredExtension && /^\.[A-Za-z0-9+_-]{1,10}$/.test(declaredExtension)
      ? declaredExtension
      : (EXTENSIONS[(language ?? '').toLowerCase()] ?? code`.txt`);

  return {
    format:
      typeof major === 'number'
        ? typeof minor === 'number'
          ? `${major}.${minor}`
          : `${major}`
        : '?',
    language,
    kernel,
    extension,
    cells: rawCells.map((cell) => readCell(cell, v3)).filter((cell): cell is Cell => cell !== null),
  };
}

export type NotebookCounts = { code: number; markdown: number; raw: number; outputs: number };

export function countCells(notebook: Notebook): NotebookCounts {
  const counts = { code: 0, markdown: 0, raw: 0, outputs: 0 };
  for (const cell of notebook.cells) {
    counts[cell.kind]++;
    if (cell.kind === 'code') counts.outputs += cell.outputs.length;
  }
  return counts;
}

export function notebookSummary(notebook: Notebook): Readout {
  const counts = countCells(notebook);
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.cellsLabel,
            value: String(notebook.cells.length),
            hint: s.cellBreakdown(counts.code, counts.markdown),
          },
          {
            label: s.language,
            value: notebook.language ?? s.unknown,
            hint: notebook.kernel ?? undefined,
          },
          { label: s.outputsLabel, value: String(counts.outputs) },
          { label: s.format, value: s.formatValue(notebook.format) },
        ],
      },
    ],
  };
}

/**
 * The code cells as one script, in the "percent" format (`# %%` between
 * cells) that VS Code, Spyder and Jupytext open as cells again.
 */
export function codeScript(notebook: Notebook): string {
  const extension = notebook.extension.toLowerCase();
  const comment = ['.py', '.r', '.jl', '.rb', '.sh', '.pl', '.ps1'].includes(extension)
    ? '#'
    : ['.sql', '.hs', '.lua'].includes(extension)
      ? '--'
      : '//';
  return (
    notebook.cells
      .filter((cell) => cell.kind === 'code')
      .map((cell) => code`${comment} %%\n${cell.source.replace(/\s+$/, '')}\n`)
      .join('\n') || ''
  );
}
