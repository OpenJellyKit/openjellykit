import { openPdf } from '@/engines/pdf-pages';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type * as PdfLib from 'pdf-lib';
import type { PDFDict, PDFObject, PDFStream } from 'pdf-lib';
import { s } from './strings';

type Lib = typeof PdfLib;

export const CATEGORIES = [
  'images',
  'fonts',
  'content',
  'forms',
  'attachments',
  'metadata',
  'otherStreams',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** One stored object with data, as it sits in the file. */
export type StreamEntry = {
  category: Category;
  /** Bytes as stored, compressed or not. */
  bytes: number;
  compressed: boolean;
  /** Image size, font name, attachment name, or the page whose content it is. */
  width?: number;
  height?: number;
  encoding?: string;
  name?: string;
  /** One-based pages that use it, directly or through a reused drawing. */
  pages: number[];
};

export type SizeAnalysis = {
  fileBytes: number;
  pageCount: number;
  totals: Record<Category, { bytes: number; count: number }>;
  /** Everything that is not stream data: dictionaries, the cross-reference index, slack. */
  structureBytes: number;
  /** The largest objects, biggest first. */
  largest: StreamEntry[];
  streamCount: number;
  uncompressed: { count: number; bytes: number };
};

/** How many of the largest objects are kept for the report. */
export const LARGEST_SHOWN = 25;

/** Streams this small are not worth mentioning when they are stored uncompressed. */
const UNCOMPRESSED_FLOOR = 16 * 1024;

const SUBSET_PREFIX = /^[A-Z]{6}\+/;

function nameText(value: PDFObject | undefined, lib: Lib): string | undefined {
  if (value instanceof lib.PDFName) return value.decodeText();
  if (value instanceof lib.PDFString || value instanceof lib.PDFHexString)
    return value.decodeText();
  return undefined;
}

function filterNames(dict: PDFDict, lib: Lib): string[] {
  const filter = dict.lookup(lib.PDFName.of(code`Filter`));
  if (filter instanceof lib.PDFName) return [filter.decodeText()];
  if (filter instanceof lib.PDFArray) {
    return filter
      .asArray()
      .map((item) => nameText(item, lib))
      .filter((name): name is string => name !== undefined);
  }
  return [];
}

function storedBytes(stream: PDFStream, lib: Lib): number {
  return stream instanceof lib.PDFRawStream ? stream.contents.length : stream.getContentsSize();
}

/**
 * Measures where a PDF's bytes go. Every stream (images, font programs, page
 * drawing instructions, attachments…) is counted at its stored size, which is
 * exact; the rest of the file is reported as structure.
 */
export async function analyzeSize(data: Uint8Array): Promise<SizeAnalysis> {
  const lib = await import('pdf-lib');
  const document = await openPdf(data);
  const { context } = document;
  const name = (key: string) => lib.PDFName.of(key);

  const fontStreams = new Map<PDFObject, string>();
  const contentStreams = new Map<PDFObject, number>();
  const usedOn = new Map<PDFObject, Set<number>>();
  const note = (target: PDFObject | undefined, page: number) => {
    if (!target) return;
    const pages = usedOn.get(target) ?? new Set<number>();
    pages.add(page);
    usedOn.set(target, pages);
  };

  // Font programs and their companion streams, named after their font.
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof lib.PDFDict)) continue;
    if (object.lookup(name(code`Type`)) === name(code`FontDescriptor`)) {
      const fontName = (nameText(object.lookup(name(code`FontName`)), lib) ?? '').replace(
        SUBSET_PREFIX,
        '',
      );
      for (const key of [code`FontFile`, code`FontFile2`, code`FontFile3`, code`CIDSet`]) {
        const ref = object.get(name(key));
        if (ref) fontStreams.set(ref, fontName);
      }
    } else if (object.lookup(name(code`Type`)) === name(code`Font`)) {
      const fontName = (nameText(object.lookup(name(code`BaseFont`)), lib) ?? '').replace(
        SUBSET_PREFIX,
        '',
      );
      for (const key of [code`ToUnicode`, code`CIDToGIDMap`]) {
        const ref = object.get(name(key));
        if (ref instanceof lib.PDFRef) fontStreams.set(ref, fontName);
      }
    }
  }

  // Which pages draw which content, images and reused drawings.
  const pages = document.getPages();
  for (const [index, page] of pages.entries()) {
    const number = index + 1;
    const contents = page.node.get(name(code`Contents`));
    // The array of content streams may itself be stored as a separate object.
    const array = context.lookup(contents);
    const items = array instanceof lib.PDFArray ? array.asArray() : contents ? [contents] : [];
    for (const item of items) {
      if (item instanceof lib.PDFRef) contentStreams.set(item, number);
    }
    const seen = new Set<PDFDict>();
    const stack: (PDFDict | undefined)[] = [page.node.Resources()];
    while (stack.length > 0) {
      const resources = stack.pop();
      if (!resources || seen.has(resources)) continue;
      seen.add(resources);
      const xobjects = resources.lookup(name(code`XObject`));
      if (!(xobjects instanceof lib.PDFDict)) continue;
      for (const ref of xobjects.values()) {
        note(ref, number);
        const xobject = context.lookup(ref);
        if (xobject instanceof lib.PDFStream) {
          const inner = xobject.dict.lookup(name(code`Resources`));
          if (inner instanceof lib.PDFDict) stack.push(inner);
        }
      }
    }
  }

  const totals = Object.fromEntries(
    CATEGORIES.map((category) => [category, { bytes: 0, count: 0 }]),
  ) as SizeAnalysis['totals'];
  const entries: StreamEntry[] = [];
  const uncompressed = { count: 0, bytes: 0 };
  let streamBytes = 0;

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof lib.PDFStream)) continue;
    const { dict } = object;
    const bytes = storedBytes(object, lib);
    const filters = filterNames(dict, lib);
    const subtype = dict.lookup(name(code`Subtype`));
    const type = dict.lookup(name(code`Type`));
    const entry: StreamEntry = {
      category: 'otherStreams',
      bytes,
      compressed: filters.length > 0,
      pages: [...(usedOn.get(ref) ?? [])].sort((a, b) => a - b),
    };
    if (fontStreams.has(ref)) {
      entry.category = 'fonts';
      entry.name = fontStreams.get(ref);
    } else if (contentStreams.has(ref)) {
      entry.category = 'content';
      entry.pages = [contentStreams.get(ref) ?? 0];
    } else if (subtype === name(code`Image`)) {
      entry.category = 'images';
      const width = dict.lookup(name(code`Width`));
      const height = dict.lookup(name(code`Height`));
      if (width instanceof lib.PDFNumber) entry.width = width.asNumber();
      if (height instanceof lib.PDFNumber) entry.height = height.asNumber();
      entry.encoding = filters.join(code` + `);
    } else if (subtype === name(code`Form`)) {
      entry.category = 'forms';
    } else if (type === name(code`EmbeddedFile`)) {
      entry.category = 'attachments';
    } else if (type === name(code`Metadata`)) {
      entry.category = 'metadata';
    }
    totals[entry.category].bytes += bytes;
    totals[entry.category].count += 1;
    streamBytes += bytes;
    if (!entry.compressed && bytes >= UNCOMPRESSED_FLOOR && entry.category !== 'attachments') {
      uncompressed.count += 1;
      uncompressed.bytes += bytes;
    }
    entries.push(entry);
  }

  entries.sort((a, b) => b.bytes - a.bytes);
  return {
    fileBytes: data.length,
    pageCount: pages.length,
    totals,
    structureBytes: Math.max(0, data.length - streamBytes),
    largest: entries.slice(0, LARGEST_SHOWN),
    streamCount: entries.length,
    uncompressed,
  };
}

/** "1–3, 5, 9" for a sorted list of pages, cut short after a dozen runs. */
export function formatPages(pages: number[]): string {
  if (pages.length === 0) return s.noPages;
  const runs: string[] = [];
  let start = pages[0] ?? 0;
  let previous = start;
  for (const page of [...pages.slice(1), Number.NaN]) {
    if (page === previous + 1) {
      previous = page;
      continue;
    }
    runs.push(start === previous ? String(start) : s.pageRange(start, previous));
    start = page;
    previous = page;
  }
  const shown = runs.slice(0, 12).join(s.listSeparator);
  return runs.length > 12 ? s.morePages(shown, runs.length - 12) : shown;
}

const LABELS: Record<Category | 'structure', string> = {
  images: s.images,
  fonts: s.fonts,
  content: s.content,
  forms: s.forms,
  attachments: s.attachments,
  metadata: s.metadata,
  otherStreams: s.otherStreams,
  structure: s.structure,
};

function percent(part: number, whole: number): string {
  if (whole <= 0) return code`0%`;
  const value = (part / whole) * 100;
  return `${formatNumber(value, value > 0 && value < 1 ? 1 : 0)}%`;
}

function describeEntry(entry: StreamEntry): string {
  switch (entry.category) {
    case 'images':
      return s.imageDetail(
        entry.width ?? 0,
        entry.height ?? 0,
        entry.encoding || s.uncompressedEncoding,
      );
    case 'fonts':
      return entry.name ? s.fontDetail(entry.name) : s.unnamedFont;
    case 'content':
      return s.pageContent(entry.pages[0] ?? 0);
    case 'forms':
      return s.formDetail;
    default:
      return entry.name ?? '';
  }
}

/** The report a person reads. */
export function sizeReadout(analysis: SizeAnalysis): Readout {
  const { fileBytes, totals } = analysis;
  const rows = [
    ...CATEGORIES.map((category) => ({ key: category, ...totals[category] })),
    { key: 'structure' as const, bytes: analysis.structureBytes, count: 0 },
  ]
    .filter((row) => row.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);
  const top = rows[0] ?? { key: 'structure' as const, bytes: 0 };
  const share = (category: Category | 'structure') =>
    fileBytes > 0
      ? (category === 'structure' ? analysis.structureBytes : totals[category].bytes) / fileBytes
      : 0;

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.fileSize, value: formatBytes(fileBytes) },
        { label: s.pages, value: formatNumber(analysis.pageCount, 0) },
        {
          label: s.images,
          value: formatBytes(totals.images.bytes),
          hint: s.imageCount(totals.images.count),
        },
        {
          label: s.fonts,
          value: formatBytes(totals.fonts.bytes),
          hint: s.fontCount(totals.fonts.count),
        },
      ],
    },
    {
      kind: 'table',
      title: s.breakdownTitle,
      columns: [s.kind, s.objects, s.size, s.share],
      rows: rows.map((row) => [
        LABELS[row.key],
        row.key === 'structure' ? s.noPages : formatNumber(row.count, 0),
        formatBytes(row.bytes),
        percent(row.bytes, fileBytes),
      ]),
      numeric: [1, 2, 3],
    },
  ];

  const tips: string[] = [];
  if (share('images') >= 0.5) tips.push(s.tipImages);
  if (share('fonts') >= 0.3) tips.push(s.tipFonts);
  if (share('attachments') >= 0.2) tips.push(s.tipAttachments);
  if (share('content') >= 0.5) tips.push(s.tipContent);
  if (share('structure') >= 0.3 && fileBytes >= 64 * 1024) tips.push(s.tipStructure);
  if (analysis.uncompressed.count > 0) {
    tips.push(s.uncompressed(analysis.uncompressed.count, analysis.uncompressed.bytes));
  }
  for (const tip of tips) sections.push({ kind: 'note', tone: 'info', text: tip });

  if (analysis.largest.length > 0) {
    sections.push({
      kind: 'table',
      title: s.largestTitle,
      columns: [s.kind, s.size, s.detail, s.usedOn],
      rows: analysis.largest.map((entry) => [
        LABELS[entry.category],
        formatBytes(entry.bytes),
        describeEntry(entry),
        formatPages(entry.pages),
      ]),
      numeric: [1],
    });
    if (analysis.streamCount > analysis.largest.length) {
      sections.push({
        kind: 'note',
        tone: 'neutral',
        text: s.moreObjects(analysis.largest.length, analysis.streamCount),
      });
    }
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.structureNote });

  return {
    summary: {
      tone: 'neutral',
      text: s.summary(fileBytes, LABELS[top.key], percent(top.bytes, fileBytes)),
    },
    sections,
  };
}
