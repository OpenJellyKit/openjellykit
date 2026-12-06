import type { FolderScan } from '@/engines/folder-entries';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

type Node = { name: string; dir: boolean; size: number; children: Map<string, Node> };

const STYLES = {
  unicode: { branch: '├── ', last: '└── ', pipe: '│   ', gap: '    ' },
  ascii: { branch: '|-- ', last: '`-- ', pipe: '|   ', gap: '    ' },
} as const;

/* ---------- patterns ---------- */

/** `*` and `?` within one name, matched without backtracking blow-up (O(name × pattern)). */
export function wildcardMatch(patternText: string, nameText: string): boolean {
  // By code point, so that ? matches one emoji or accented letter.
  const pattern = Array.from(patternText);
  const name = Array.from(nameText);
  let p = 0;
  let n = 0;
  let star = -1;
  let resume = 0;
  while (n < name.length) {
    const c = pattern[p];
    if (c === '?' || (c !== undefined && c !== '*' && c === name[n])) {
      p++;
      n++;
    } else if (c === '*') {
      star = p++;
      resume = n;
    } else if (star >= 0) {
      p = star + 1;
      n = ++resume;
    } else return false;
  }
  while (pattern[p] === '*') p++;
  return p === pattern.length;
}

/** Path patterns: segments matched one by one, `**` standing for any number of folders. */
function segmentsMatch(pattern: readonly string[], path: readonly string[]): boolean {
  // seen[i][j]: pattern from i cannot match path from j. Keeps `**` runs polynomial.
  const failed = new Set<number>();
  const width = path.length + 1;
  const go = (i: number, j: number): boolean => {
    if (failed.has(i * width + j)) return false;
    let result: boolean;
    if (i === pattern.length) result = j === path.length;
    else if (pattern[i] === '**') result = go(i + 1, j) || (j < path.length && go(i, j + 1));
    else
      result =
        j < path.length && wildcardMatch(pattern[i] ?? '', path[j] ?? '') && go(i + 1, j + 1);
    if (!result) failed.add(i * width + j);
    return result;
  };
  return go(0, 0);
}

export type Matcher = (path: readonly string[]) => boolean;

/**
 * Builds the ignore test. A pattern without a slash matches an item's name at any depth; one
 * with a slash is matched against the item's path from the top folder.
 */
export function compileIgnore(text: string): Matcher {
  const patterns = text
    .split(/[,\n]/)
    .map((part) => part.trim().replace(/^\/+|\/+$/g, ''))
    .filter((part) => part !== '');
  const names = patterns.filter((p) => !p.includes('/'));
  const paths = patterns.filter((p) => p.includes('/')).map((p) => p.split('/').filter(Boolean));
  return (path) => {
    const name = path[path.length - 1] ?? '';
    return (
      names.some((pattern) => pattern === '**' || wildcardMatch(pattern, name)) ||
      paths.some((pattern) => segmentsMatch(pattern, path))
    );
  };
}

/* ---------- tree ---------- */

function newNode(name: string, dir: boolean): Node {
  return { name, dir, size: 0, children: new Map() };
}

export type Tree = { root: Node; ignored: number };

/**
 * Builds the tree. When every path starts with the same folder (a dropped folder), that folder is
 * the root; otherwise the root is ".". Ignored items, and everything inside ignored folders, are
 * left out and counted once each.
 */
export function buildTree(scan: Pick<FolderScan, 'files' | 'folders'>, ignore: Matcher): Tree {
  const split = (path: string) => path.split('/').filter(Boolean);
  const all = [...scan.folders.map(split), ...scan.files.map((f) => split(f.path))];
  const firsts = new Set(all.map((parts) => parts[0]));
  const [onlyFirst] = firsts;
  const single =
    firsts.size === 1 &&
    onlyFirst !== undefined &&
    scan.files.every((f) => split(f.path).length > 1);
  const root = newNode(single ? onlyFirst : '.', true);
  const skip = single ? 1 : 0;
  const ignoredPaths = new Set<string>();
  let ignored = 0;

  const place = (parts: string[], isFile: boolean, size: number) => {
    const inner = parts.slice(skip);
    let node = root;
    for (let i = 0; i < inner.length; i++) {
      const name = inner[i] ?? '';
      let child = node.children.get(name);
      // Each item is tested against the patterns once, when it is first met.
      if (!child) {
        const relative = inner.slice(0, i + 1);
        const key = relative.join('/');
        if (ignoredPaths.has(key)) return;
        if (ignore(relative)) {
          ignoredPaths.add(key);
          ignored++;
          return;
        }
        child = newNode(name, !(isFile && i === inner.length - 1));
        node.children.set(name, child);
      }
      node = child;
    }
    if (isFile) {
      // The file's size counts towards every folder above it.
      root.size += size;
      let walk = root;
      for (const name of inner) {
        const next = walk.children.get(name);
        if (!next) break;
        next.size += size;
        walk = next;
      }
    }
  };
  for (const parts of scan.folders.map(split)) place(parts, false, 0);
  for (const file of scan.files) place(split(file.path), true, file.size);
  return { root, ignored };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export type Rendered = { text: string; folders: number; files: number };

/** Draws the tree as text, in the manner of the `tree` command. */
export function renderTree(root: Node, options: Options): Rendered {
  const style = STYLES[options.style];
  const lines: string[] = [];
  let folders = 0;
  let files = 0;
  const label = (node: Node) => {
    const name =
      node.dir && !(node === root && node.name === '.') ? code`${node.name}/` : node.name;
    return options.showSizes ? code`${name}  (${formatBytes(node.size)})` : name;
  };
  const order = (node: Node) =>
    [...node.children.values()]
      .filter((child) => child.dir || !options.foldersOnly)
      .sort((a, b) =>
        options.dirsFirst && a.dir !== b.dir ? (a.dir ? -1 : 1) : collator.compare(a.name, b.name),
      );

  lines.push(label(root));
  // An explicit stack: a hostile folder could nest deeper than the call stack allows.
  type Frame = { node: Node; prefix: string; depth: number };
  const stack: Frame[] = [];
  const pushChildren = (node: Node, prefix: string, depth: number) => {
    if (options.depth > 0 && depth > options.depth) return;
    const children = order(node);
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i];
      if (!child) continue;
      const lastChild = i === children.length - 1;
      stack.push({ node: child, prefix: `${prefix}${lastChild ? '\u0000' : '\u0001'}`, depth });
    }
  };
  pushChildren(root, '', 1);
  while (stack.length > 0) {
    const frame = stack.pop();
    if (!frame) break;
    const marks = frame.prefix;
    let indent = '';
    for (let i = 0; i < marks.length - 1; i++)
      indent += marks[i] === '\u0000' ? style.gap : style.pipe;
    const connector = marks.endsWith('\u0000') ? style.last : style.branch;
    lines.push(`${indent}${connector}${label(frame.node)}`);
    if (frame.node.dir) {
      folders++;
      pushChildren(frame.node, marks, frame.depth + 1);
    } else files++;
  }
  return { text: lines.join('\n'), folders, files };
}

/** The whole job: tree text plus a summary, as a readout. */
export function folderTree(
  scan: Pick<FolderScan, 'files' | 'folders'>,
  options: Options,
): {
  readout: Readout;
  text: string;
} {
  if (scan.files.length === 0 && scan.folders.length === 0) throw new ToolError(s.nothingDropped);
  const tree = buildTree(scan, compileIgnore(options.ignore));
  if (tree.root.children.size === 0 && tree.ignored > 0) throw new ToolError(s.everythingIgnored);
  const rendered = renderTree(tree.root, options);
  const text = `${rendered.text}\n\n${s.counts(rendered.folders, rendered.files)}\n`;
  const readout: Readout = {
    summary: { tone: 'ok', text: s.counts(rendered.folders, rendered.files) },
    sections: [{ kind: 'code', text }],
  };
  if (tree.ignored > 0) {
    readout.sections.push({ kind: 'note', tone: 'info', text: s.ignoredCount(tree.ignored) });
  }
  return { readout, text };
}
