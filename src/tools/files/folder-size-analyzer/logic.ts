import { extensionOf } from '@/lib/files';
import { code } from '@/lib/strings';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** One file found in the folder: its path inside what was dropped, and its size in bytes. */
export type Entry = { path: string; size: number };

type Kind =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'spreadsheet'
  | 'archive'
  | 'code'
  | 'font'
  | 'program'
  | 'other';

const KIND_EXTS: Record<Exclude<Kind, 'other'>, string> = {
  image: code`jpg jpeg png gif webp avif heic heif bmp tif tiff svg ico psd raw cr2 cr3 nef arw dng jxl`,
  video: code`mp4 m4v mov mkv webm avi wmv flv mpg mpeg 3gp m2ts mts`,
  audio: code`mp3 wav flac aac m4a ogg oga opus wma aif aiff mid midi`,
  document: code`pdf doc docx odt rtf txt md pages epub ppt pptx odp key tex`,
  spreadsheet: code`xls xlsx xlsm ods csv tsv numbers json xml yaml yml sqlite db parquet`,
  archive: code`zip rar 7z tar gz tgz bz2 xz zst iso dmg cab`,
  code: code`js mjs cjs ts tsx jsx py rb go rs java kt swift c h cpp hpp cs php html htm css scss sh bat ps1 sql lua r vue svelte`,
  font: code`ttf otf woff woff2 ttc eot`,
  program: code`exe dll so dylib app msi apk deb rpm bin wasm class jar o a lib`,
};

let kindByExt: Map<string, Kind> | null = null;

function kindOf(ext: string): Kind {
  if (!kindByExt) {
    kindByExt = new Map();
    for (const [kind, list] of Object.entries(KIND_EXTS) as [Kind, string][]) {
      for (const e of list.split(' ')) if (!kindByExt.has(e)) kindByExt.set(e, kind);
    }
  }
  return kindByExt.get(ext) ?? 'other';
}

const KIND_LABEL: Record<Kind, string> = {
  image: s.kindImage,
  video: s.kindVideo,
  audio: s.kindAudio,
  document: s.kindDocument,
  spreadsheet: s.kindSpreadsheet,
  archive: s.kindArchive,
  code: s.kindCode,
  font: s.kindFont,
  program: s.kindProgram,
  other: s.kindOther,
};

type Group = { name: string; size: number; count: number };

export type Summary = {
  totalSize: number;
  files: Entry[];
  /** Every folder below the top level, with the total size and file count of everything in it. */
  folders: Group[];
  extensions: Group[];
  kinds: Group[];
};

function normalise(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Totals by folder, extension and kind. When everything sits in one top-level
 * folder (as when a folder is dropped), that folder is the whole and is not
 * listed as one of its own parts.
 */
export function summarise(entries: readonly Entry[]): Summary {
  const files = entries.map((e) => ({ path: normalise(e.path), size: Math.max(0, e.size) }));
  const firstSegments = new Set(
    files.map((f) => (f.path.includes('/') ? f.path.split('/')[0] : '')),
  );
  const root = firstSegments.size === 1 ? ([...firstSegments][0] ?? '') : '';

  const folders = new Map<string, Group>();
  const extensions = new Map<string, Group>();
  const kinds = new Map<Kind, Group>();
  let totalSize = 0;

  for (const file of files) {
    totalSize += file.size;
    const parts = file.path.split('/');
    for (let depth = 1; depth < parts.length; depth++) {
      const folder = parts.slice(0, depth).join('/');
      if (folder === root) continue;
      const group = folders.get(folder) ?? { name: folder, size: 0, count: 0 };
      group.size += file.size;
      group.count += 1;
      folders.set(folder, group);
    }
    const ext = extensionOf(parts.at(-1) ?? '');
    const byExt = extensions.get(ext) ?? { name: ext, size: 0, count: 0 };
    byExt.size += file.size;
    byExt.count += 1;
    extensions.set(ext, byExt);
    const kind = kindOf(ext);
    const byKind = kinds.get(kind) ?? { name: kind, size: 0, count: 0 };
    byKind.size += file.size;
    byKind.count += 1;
    kinds.set(kind, byKind);
  }

  return {
    totalSize,
    files,
    folders: [...folders.values()],
    extensions: [...extensions.values()],
    kinds: [...kinds.values()],
  };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function sortGroups<T extends { size: number; count?: number }>(
  items: readonly T[],
  sort: Options['sort'],
  name: (item: T) => string,
): T[] {
  return [...items].sort((a, b) => {
    if (sort === 'name') return collator.compare(name(a), name(b));
    const primary = sort === 'count' ? (b.count ?? 0) - (a.count ?? 0) : b.size - a.size;
    return primary || b.size - a.size || collator.compare(name(a), name(b));
  });
}

/** A share of the total, to one decimal place, never "0%" for something that is not nothing. */
export function share(part: number, total: number): string {
  if (total <= 0) return '0%';
  const percent = (part / total) * 100;
  if (part > 0 && percent < 0.1) return '<0.1%';
  return `${formatNumber(percent, 1)}%`;
}

/** The report for a set of files, as the chosen view. */
export function analyze(entries: readonly Entry[], options: Options): Readout {
  if (entries.length === 0)
    return { summary: { tone: 'neutral', text: s.emptyFolder }, sections: [] };
  const summary = summarise(entries);
  const limit = Number(options.top);
  const total = summary.totalSize;
  const sections: ReadoutSection[] = [];
  const largest = summary.files.reduce((a, b) => (b.size > a.size ? b : a));

  const headline = {
    tone: 'info' as const,
    text: s.summary(
      formatBytes(total),
      s.files(summary.files.length),
      s.folders(summary.folders.length),
    ),
  };

  if (options.view === 'types') {
    sections.push({
      kind: 'stats',
      stats: [
        { label: s.totalSize, value: formatBytes(total) },
        { label: s.fileCount, value: formatNumber(summary.files.length, 0) },
        { label: s.typeCount, value: formatNumber(summary.extensions.length, 0) },
        { label: s.folderCount, value: formatNumber(summary.folders.length, 0) },
      ],
    });
    const kinds = sortGroups(summary.kinds, options.sort, (g) => KIND_LABEL[g.name as Kind]);
    sections.push({
      kind: 'table',
      title: s.byKind,
      columns: [s.colKind, s.colFiles, s.colSize, s.colShare],
      rows: kinds.map((g) => [
        KIND_LABEL[g.name as Kind],
        formatNumber(g.count, 0),
        formatBytes(g.size),
        share(g.size, total),
      ]),
      numeric: [1, 2, 3],
    });
    const exts = sortGroups(summary.extensions, options.sort, (g) => g.name);
    sections.push({
      kind: 'table',
      title: s.byExtension,
      columns: [s.colExtension, s.colFiles, s.colSize, s.colShare],
      rows: exts
        .slice(0, limit)
        .map((g) => [
          g.name ? `.${g.name}` : s.noExtension,
          formatNumber(g.count, 0),
          formatBytes(g.size),
          share(g.size, total),
        ]),
      numeric: [1, 2, 3],
    });
    if (exts.length > limit) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.showingExtensions(formatNumber(limit, 0), formatNumber(exts.length, 0)),
      });
    }
    return { summary: headline, sections };
  }

  sections.push({
    kind: 'stats',
    stats: [
      { label: s.totalSize, value: formatBytes(total) },
      { label: s.fileCount, value: formatNumber(summary.files.length, 0) },
      { label: s.folderCount, value: formatNumber(summary.folders.length, 0) },
      { label: s.largestFile, value: formatBytes(largest.size), hint: largest.path },
    ],
  });

  const fileSort = options.sort === 'count' ? 'size' : options.sort;
  const files = sortGroups(summary.files, fileSort, (f) => f.path);
  sections.push({
    kind: 'table',
    title: fileSort === 'name' ? s.allFiles : s.largestFiles,
    columns: [s.colPath, s.colSize, s.colShare],
    rows: files.slice(0, limit).map((f) => [f.path, formatBytes(f.size), share(f.size, total)]),
    numeric: [1, 2],
  });
  if (files.length > limit) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.showingFiles(formatNumber(limit, 0), formatNumber(files.length, 0)),
    });
  }

  if (summary.folders.length > 0) {
    const folders = sortGroups(summary.folders, options.sort, (g) => g.name);
    sections.push({
      kind: 'table',
      title: options.sort === 'name' ? s.allFolders : s.largestFolders,
      columns: [s.colFolder, s.colFiles, s.colSize, s.colShare],
      rows: folders
        .slice(0, limit)
        .map((g) => [
          `${g.name}/`,
          formatNumber(g.count, 0),
          formatBytes(g.size),
          share(g.size, total),
        ]),
      numeric: [1, 2, 3],
    });
    if (folders.length > limit) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.showingFolders(formatNumber(limit, 0), formatNumber(folders.length, 0)),
      });
    }
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.sizeHint });
  return { summary: headline, sections };
}
