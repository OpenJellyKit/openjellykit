/* eslint-disable toolbox/no-hardcoded-strings -- every string here is PDF syntax (dictionary keys, structure types) or XMP markup, not text anyone reads. */
/**
 * Facts that decide whether assistive technology can use a PDF: the logical
 * structure tree (element types after the role map, headings in order,
 * figures and their alternative text, tables and their header cells), the tab
 * order of pages, whether the viewer shows the title, and where the content
 * streams draw text and images relative to tagged marked content.
 *
 * Everything here walks iteratively under the work caps in
 * `ACCESSIBILITY_LIMITS`: a structure tree with loops, absurd depth or a
 * million children ends in `truncated` or `repeatedElements`, never in a stack
 * overflow or a frozen thread.
 */
import type * as PdfLib from 'pdf-lib';
import { scanContent, type ContentHandlers, type Coverage, type ScanBudget } from './content';
import { inherited, type PdfReader } from './document';

type PDFObject = PdfLib.PDFObject;
type PDFDict = PdfLib.PDFDict;

/** Work caps for the accessibility walk. */
export const ACCESSIBILITY_LIMITS = {
  /** Structure-tree items visited (elements, marked-content references, object references). */
  structureItems: 500_000,
  /** Headings kept in order; past this they are counted but not listed. */
  headings: 10_000,
  /** Role-map hops followed for one type before it counts as unmapped. */
  roleMapHops: 16,
  /** Unmapped type names listed. */
  unmappedTypes: 50,
  /** Content-stream operators read across the whole document. */
  contentOperators: 5_000_000,
  /** Decoded content-stream bytes read across the whole document, pages and forms together. */
  contentBytes: 64 * 1024 * 1024,
  /** Form XObjects nested inside one another. */
  formDepth: 12,
};

/** The structure types the PDF 1.7 and PDF 2.0 standards define. Hn (n ≥ 1) is matched separately. */
const STANDARD_TYPES = new Set([
  'Document',
  'DocumentFragment',
  'Part',
  'Art',
  'Sect',
  'Div',
  'Aside',
  'BlockQuote',
  'Caption',
  'TOC',
  'TOCI',
  'Index',
  'NonStruct',
  'Private',
  'Title',
  'FENote',
  'P',
  'H',
  'L',
  'LI',
  'Lbl',
  'LBody',
  'Table',
  'TR',
  'TH',
  'TD',
  'THead',
  'TBody',
  'TFoot',
  'Span',
  'Quote',
  'Note',
  'Reference',
  'BibEntry',
  'Code',
  'Link',
  'Annot',
  'Ruby',
  'RB',
  'RT',
  'RP',
  'Warichu',
  'WT',
  'WP',
  'Figure',
  'Formula',
  'Form',
  'Sub',
  'Em',
  'Strong',
  'Artifact',
]);

const NUMBERED_HEADING = /^H([1-9]\d{0,2})$/;

export type HeadingFact = {
  /** 1 for H1 and so on; null for the unnumbered `H`. */
  level: number | null;
  /** 1-based page the heading's element names, when it names one. */
  page: number | null;
};

export type StructureFacts = {
  /** Structure elements reached, each counted once. */
  elements: number;
  /** Marked-content references (MCIDs) the tree holds. */
  markedContentRefs: number;
  /** Object references (OBJR: links, form fields, other annotations). */
  objectRefs: number;
  /** The deepest nesting reached; the root's children are depth 1. */
  maxDepth: number;
  /** Element counts by type, after the role map; an unmapped type keeps its own name. Most common first. */
  types: { type: string; count: number }[];
  /** Types that neither are standard nor map to a standard type through the role map. */
  unmappedTypes: string[];
  /** Headings in document order (the first `ACCESSIBILITY_LIMITS.headings`). */
  headings: HeadingFact[];
  /** All headings, including those past the list's cap. */
  headingCount: number;
  figures: {
    total: number;
    /**
     * Have `/Alt` or `/ActualText` with readable, non-empty text, or sit inside an element that
     * has: an element's description stands for its children too.
     */
    withAlternative: number;
    /** Have `/Alt` or `/ActualText`, but the file is encrypted, so the text cannot be read. */
    unreadable: number;
    /** Have neither, or only an empty one. */
    without: number;
    /** 1-based pages of the figures without alternative text, when the element names its page. */
    pagesWithout: number[];
  };
  tables: {
    total: number;
    /** Tables with at least one `TH` cell inside them. */
    withHeaderCells: number;
    pagesWithoutHeaderCells: number[];
  };
  /** 1-based pages whose marked content the tree references. */
  pagesReached: number[];
  /** `/ParentTree` is present, so content can be traced back to its element. */
  parentTree: boolean;
  /** An element is reached more than once: a loop, or an element shared between parents. */
  repeatedElements: boolean;
  /** The walk stopped at `ACCESSIBILITY_LIMITS.structureItems`; counts are then lower bounds. */
  truncated: boolean;
};

export type ContentFacts = {
  /** Pages whose content streams were read to the end. */
  pagesScanned: number;
  /** Pages whose content could not be decoded (unsupported filter, too large). */
  pagesUnreadable: number[];
  /** The operator budget ran out; later pages are not scanned. */
  truncated: boolean;
  /** Marked-content sequences carrying an MCID. */
  taggedSequences: number;
  /** Marked-content sequences tagged `/Artifact`. */
  artifactSequences: number;
  /** Text-showing operators inside tagged content or an artifact. */
  textInside: number;
  /** Text-showing operators outside both tagged content and artifacts. */
  textOutside: number;
  pagesWithTextOutside: number[];
  /** Images drawn (XObjects and inline images), by where they are drawn. */
  images: { tagged: number; artifact: number; outside: number };
  pagesWithImagesOutside: number[];
  /** Pages with an EMC that closes nothing, or a sequence left open. */
  unbalancedPages: number[];
  /** Pages with at least one MCID in their content. */
  pagesWithTaggedContent: number[];
};

export type TabOrderFacts = {
  /** Pages whose `/Tabs` is `/S`: annotations are visited in structure order. */
  structure: number[];
  /** Pages whose `/Tabs` is `/R`, `/C`, `/A`, `/W` or something else. */
  other: number[];
  /** Pages with no `/Tabs`. */
  missing: number[];
  /** Pages with at least one annotation (links, form fields, comments). */
  withAnnotations: number[];
};

export type AccessibilityFacts = {
  /** Null when the catalog has no `/StructTreeRoot`. */
  structure: StructureFacts | null;
  /** `/ViewerPreferences /DisplayDocTitle`; null when the entry is absent. */
  displayDocTitle: boolean | null;
  /** `/Lang` is present in the catalog, readable or not. */
  languageDeclared: boolean;
  /** `/Title` is present in the document information dictionary, readable or not. */
  titleDeclared: boolean;
  /** The first `dc:title` entry in the XMP metadata. */
  xmpTitle: string | null;
  tabs: TabOrderFacts;
  /** Null when the file is encrypted: its content streams cannot be read without the password. */
  content: ContentFacts | null;
  unresolved: UnresolvedFacts;
};

/**
 * References that resolved to nothing: the object is missing, or pdf-lib could
 * not read it. In an encrypted file this is usually an object inside an
 * encrypted object stream, which exists but cannot be read without the password.
 */
export type UnresolvedFacts = {
  /** Catalog entries (`MarkInfo`, `StructTreeRoot`, `Lang`, `ViewerPreferences`, `Metadata`, `Outlines`) and the trailer's `Info` that are references to nothing. Sorted. */
  entries: string[];
  /** Misses while reading the catalog, information dictionary, outline and forms. */
  document: number;
  /** Misses while walking the pages' resources (fonts, images, forms, annotations). */
  resources: number;
  /** Misses while walking the structure tree. */
  structure: number;
  /** Misses while reading each page's `/Tabs` and `/Annots`. */
  pages: number;
};

const CATALOG_ENTRIES = [
  'Lang',
  'MarkInfo',
  'Metadata',
  'Outlines',
  'StructTreeRoot',
  'ViewerPreferences',
];

function sortedPages(set: Set<number>): number[] {
  return [...set].sort((a, b) => a - b);
}

type Frame = {
  items: PDFObject[];
  index: number;
  depth: number;
  page: number | null;
  /** Index into the table list of the nearest Table ancestor, or -1. */
  table: number;
  /** Whether an ancestor carries `/Alt` or `/ActualText`, which describes its children too. */
  described: Described;
};

type Described = 'yes' | 'unreadable' | 'no';

class RoleMap {
  private readonly cache = new Map<string, string | null>();

  constructor(
    private readonly r: PdfReader,
    private readonly map: PDFDict | undefined,
  ) {}

  /** The standard type a name resolves to, or null when it does not resolve. */
  resolve(name: string): string | null {
    const cached = this.cache.get(name);
    if (cached !== undefined) return cached;
    let current: string | null = name;
    let result: string | null = null;
    for (let hop = 0; current !== null && hop <= ACCESSIBILITY_LIMITS.roleMapHops; hop += 1) {
      if (STANDARD_TYPES.has(current) || NUMBERED_HEADING.test(current)) {
        result = current;
        break;
      }
      current = this.r.name(this.r.get(this.map, current));
    }
    this.cache.set(name, result);
    return result;
  }
}

/** Walks the structure tree depth-first, in document order, without recursion. */
export function readStructure(
  r: PdfReader,
  root: PDFDict,
  pageIndex: Map<object, number>,
  signal?: AbortSignal,
): StructureFacts {
  const roles = new RoleMap(r, r.dict(r.get(root, 'RoleMap')));
  const typeCounts = new Map<string, number>();
  const unmapped = new Set<string>();
  const seen = new Set<object>();
  const headings: HeadingFact[] = [];
  const pagesReached = new Set<number>();
  const figurePages = new Set<number>();
  const tables: { headers: boolean; page: number | null }[] = [];
  const facts: StructureFacts = {
    elements: 0,
    markedContentRefs: 0,
    objectRefs: 0,
    maxDepth: 0,
    types: [],
    unmappedTypes: [],
    headings,
    headingCount: 0,
    figures: { total: 0, withAlternative: 0, unreadable: 0, without: 0, pagesWithout: [] },
    tables: { total: 0, withHeaderCells: 0, pagesWithoutHeaderCells: [] },
    pagesReached: [],
    parentTree: r.get(root, 'ParentTree') !== undefined,
    repeatedElements: false,
    truncated: false,
  };

  const pageOf = (value: PDFObject | undefined): number | null => {
    const dict = r.dict(value);
    const index = dict ? pageIndex.get(dict) : undefined;
    return index === undefined ? null : index + 1;
  };
  const kidsOf = (value: PDFObject | undefined): PDFObject[] => {
    const object = r.deref(value);
    if (object === undefined) return [];
    return object instanceof r.lib.PDFArray ? object.asArray() : [object];
  };
  const hasText = (dict: PDFDict, key: string): Described => {
    const value = r.get(dict, key);
    if (value === undefined) return 'no';
    if (r.encrypted) {
      return value instanceof r.lib.PDFString || value instanceof r.lib.PDFHexString
        ? 'unreadable'
        : 'no';
    }
    return r.text(value) ? 'yes' : 'no';
  };

  const stack: Frame[] = [
    { items: kidsOf(r.get(root, 'K')), index: 0, depth: 1, page: null, table: -1, described: 'no' },
  ];
  let visits = 0;
  while (stack.length > 0) {
    const frame = stack[stack.length - 1] as Frame;
    if (frame.index >= frame.items.length) {
      stack.pop();
      continue;
    }
    const item = frame.items[frame.index] as PDFObject;
    frame.index += 1;
    visits += 1;
    if (visits > ACCESSIBILITY_LIMITS.structureItems) {
      facts.truncated = true;
      break;
    }
    if (visits % 20_000 === 0) signal?.throwIfAborted();

    const object = r.deref(item);
    if (object instanceof r.lib.PDFNumber) {
      facts.markedContentRefs += 1;
      if (frame.page !== null) pagesReached.add(frame.page);
      continue;
    }
    const dict = r.dict(object);
    if (!dict) continue;
    const kind = r.name(r.get(dict, 'Type'));
    if (kind === 'MCR') {
      facts.markedContentRefs += 1;
      const page = pageOf(r.get(dict, 'Pg')) ?? frame.page;
      if (page !== null) pagesReached.add(page);
      continue;
    }
    if (kind === 'OBJR') {
      facts.objectRefs += 1;
      continue;
    }
    const own = r.name(r.get(dict, 'S'));
    if (own === null) continue;
    if (seen.has(dict)) {
      facts.repeatedElements = true;
      continue;
    }
    seen.add(dict);
    facts.elements += 1;
    facts.maxDepth = Math.max(facts.maxDepth, frame.depth);

    const standard = roles.resolve(own);
    if (standard === null && unmapped.size < ACCESSIBILITY_LIMITS.unmappedTypes) unmapped.add(own);
    const type = standard ?? own;
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
    const page = pageOf(r.get(dict, 'Pg')) ?? frame.page;
    let table = frame.table;
    const alt = hasText(dict, 'Alt');
    const actual = alt === 'yes' || frame.described === 'yes' ? 'yes' : hasText(dict, 'ActualText');
    const described: Described =
      alt === 'yes' || actual === 'yes' || frame.described === 'yes'
        ? 'yes'
        : alt === 'unreadable' || actual === 'unreadable' || frame.described === 'unreadable'
          ? 'unreadable'
          : 'no';

    const heading = NUMBERED_HEADING.exec(type);
    if (heading || type === 'H') {
      facts.headingCount += 1;
      if (headings.length < ACCESSIBILITY_LIMITS.headings) {
        headings.push({ level: heading ? Number(heading[1]) : null, page });
      }
    } else if (type === 'Figure') {
      facts.figures.total += 1;
      if (described === 'yes') facts.figures.withAlternative += 1;
      else if (described === 'unreadable') facts.figures.unreadable += 1;
      else {
        facts.figures.without += 1;
        if (page !== null) figurePages.add(page);
      }
    } else if (type === 'Table') {
      table = tables.length;
      tables.push({ headers: false, page });
    } else if (type === 'TH') {
      const owner = tables[frame.table];
      if (owner) owner.headers = true;
    }

    const kids = kidsOf(r.get(dict, 'K'));
    if (kids.length > 0) {
      stack.push({ items: kids, index: 0, depth: frame.depth + 1, page, table, described });
    }
  }

  facts.types = [...typeCounts.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  facts.unmappedTypes = [...unmapped].sort();
  facts.figures.pagesWithout = sortedPages(figurePages);
  facts.tables.total = tables.length;
  facts.tables.withHeaderCells = tables.filter((table) => table.headers).length;
  facts.tables.pagesWithoutHeaderCells = sortedPages(
    new Set(
      tables
        .filter((table) => !table.headers && table.page !== null)
        .map((table) => table.page as number),
    ),
  );
  facts.pagesReached = sortedPages(pagesReached);
  return facts;
}

export function readTabOrder(r: PdfReader, pages: PDFDict[]): TabOrderFacts {
  const facts: TabOrderFacts = { structure: [], other: [], missing: [], withAnnotations: [] };
  for (const [index, node] of pages.entries()) {
    const page = index + 1;
    const tabs = r.name(r.get(node, 'Tabs'));
    if (tabs === 'S') facts.structure.push(page);
    else if (tabs === null) facts.missing.push(page);
    else facts.other.push(page);
    if (r.array(r.get(node, 'Annots')).length > 0) facts.withAnnotations.push(page);
  }
  return facts;
}

type Counts = {
  text: Record<Coverage, number>;
  images: Record<Coverage, number>;
  tagged: number;
  artifacts: number;
  unbalanced: boolean;
};

const emptyCounts = (): Counts => ({
  text: { tagged: 0, artifact: 0, none: 0 },
  images: { tagged: 0, artifact: 0, none: 0 },
  tagged: 0,
  artifacts: 0,
  unbalanced: false,
});

function addCounts(into: Counts, from: Counts): void {
  for (const key of ['tagged', 'artifact', 'none'] as const) {
    into.text[key] += from.text[key];
    into.images[key] += from.images[key];
  }
  into.tagged += from.tagged;
  into.artifacts += from.artifacts;
}

/** Reads every page's content streams, following forms, under one operator budget. */
export class ContentReader {
  private readonly budget: ScanBudget = { operators: ACCESSIBILITY_LIMITS.contentOperators };
  /** Per form and starting coverage: what drawing it once adds. */
  private readonly forms = new Map<object, Map<Coverage, Counts>>();
  private readonly active = new Set<object>();
  private bytesLeft = ACCESSIBILITY_LIMITS.contentBytes;
  truncated = false;

  constructor(private readonly r: PdfReader) {}

  /** Null when the page's content cannot be decoded. */
  page(node: PDFDict): Counts | null {
    const r = this.r;
    const contents = r.deref(r.get(node, 'Contents'));
    const streams =
      contents instanceof r.lib.PDFArray ? contents.asArray() : contents ? [contents] : [];
    const parts: Uint8Array[] = [];
    let total = 0;
    for (const stream of streams) {
      const bytes = r.streamBytes(stream);
      if (!bytes) return null;
      // A page can list one large stream many times: stop before holding or scanning them all.
      total += bytes.length + 1;
      if (total > this.bytesLeft) {
        this.truncated = true;
        return null;
      }
      parts.push(bytes);
    }
    this.bytesLeft -= total;
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      joined.set(part, offset);
      joined[offset + part.length] = 10;
      offset += part.length + 1;
    }
    return this.scan(joined, inherited(r, node, 'Resources'), 'none', 0);
  }

  private scan(
    data: Uint8Array,
    resources: PDFDict | undefined,
    initial: Coverage,
    depth: number,
  ): Counts {
    const r = this.r;
    const counts = emptyCounts();
    const xobjects = r.dict(r.get(resources, 'XObject'));
    const properties = r.dict(r.get(resources, 'Properties'));
    const handlers: ContentHandlers = {
      propertiesHaveMcid: (name) =>
        r.number(r.get(r.dict(r.get(properties, name)), 'MCID')) !== null,
      text: (coverage) => {
        counts.text[coverage] += 1;
      },
      inlineImage: (coverage) => {
        counts.images[coverage] += 1;
      },
      marked: (kind) => {
        if (kind === 'tagged') counts.tagged += 1;
        else if (kind === 'artifact') counts.artifacts += 1;
      },
      xobject: (name, coverage) => {
        const stream = r.deref(r.get(xobjects, name));
        if (!(stream instanceof r.lib.PDFStream)) return;
        const subtype = r.name(r.get(stream.dict, 'Subtype'));
        if (subtype === 'Image') counts.images[coverage] += 1;
        else if (subtype === 'Form') addCounts(counts, this.form(stream, coverage, depth + 1));
      },
    };
    const result = scanContent(data, handlers, initial, this.budget);
    if (result.truncated) this.truncated = true;
    counts.unbalanced = result.unbalanced;
    return counts;
  }

  private form(stream: PdfLib.PDFStream, coverage: Coverage, depth: number): Counts {
    if (depth > ACCESSIBILITY_LIMITS.formDepth || this.active.has(stream) || this.truncated) {
      return emptyCounts();
    }
    let byCoverage = this.forms.get(stream);
    const cached = byCoverage?.get(coverage);
    if (cached) return cached;
    const bytes = this.r.streamBytes(stream);
    if (!bytes) return emptyCounts();
    if (bytes.length > this.bytesLeft) {
      this.truncated = true;
      return emptyCounts();
    }
    this.bytesLeft -= bytes.length;
    this.active.add(stream);
    const counts = this.scan(
      bytes,
      this.r.dict(this.r.get(stream.dict, 'Resources')),
      coverage,
      depth,
    );
    this.active.delete(stream);
    // A form's own imbalance is its own; it does not unbalance the page drawing it.
    counts.unbalanced = false;
    if (!byCoverage) {
      byCoverage = new Map();
      this.forms.set(stream, byCoverage);
    }
    byCoverage.set(coverage, counts);
    return counts;
  }
}

export function readContent(r: PdfReader, pages: PDFDict[], signal?: AbortSignal): ContentFacts {
  const reader = new ContentReader(r);
  const unreadable: number[] = [];
  const textOutside = new Set<number>();
  const imagesOutside = new Set<number>();
  const unbalanced: number[] = [];
  const tagged: number[] = [];
  const facts: ContentFacts = {
    pagesScanned: 0,
    pagesUnreadable: unreadable,
    truncated: false,
    taggedSequences: 0,
    artifactSequences: 0,
    textInside: 0,
    textOutside: 0,
    pagesWithTextOutside: [],
    images: { tagged: 0, artifact: 0, outside: 0 },
    pagesWithImagesOutside: [],
    unbalancedPages: unbalanced,
    pagesWithTaggedContent: tagged,
  };
  for (const [index, node] of pages.entries()) {
    if (index % 20 === 0) signal?.throwIfAborted();
    const page = index + 1;
    const counts = reader.page(node);
    if (reader.truncated) {
      facts.truncated = true;
      break;
    }
    if (!counts) {
      unreadable.push(page);
      continue;
    }
    facts.pagesScanned += 1;
    facts.taggedSequences += counts.tagged;
    facts.artifactSequences += counts.artifacts;
    facts.textInside += counts.text.tagged + counts.text.artifact;
    facts.textOutside += counts.text.none;
    facts.images.tagged += counts.images.tagged;
    facts.images.artifact += counts.images.artifact;
    facts.images.outside += counts.images.none;
    if (counts.text.none > 0) textOutside.add(page);
    if (counts.images.none > 0) imagesOutside.add(page);
    if (counts.unbalanced) unbalanced.push(page);
    if (counts.tagged > 0) tagged.push(page);
  }
  facts.pagesWithTextOutside = sortedPages(textOutside);
  facts.pagesWithImagesOutside = sortedPages(imagesOutside);
  return facts;
}

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** The first `rdf:li` of `dc:title` in an XMP packet, or null. */
export function xmpTitle(xmp: string): string | null {
  const block = /<dc:title\b[^>]*>([\s\S]{0,20000}?)<\/dc:title>/.exec(xmp);
  if (!block?.[1]) return null;
  const item = /<rdf:li\b[^>]*>([^<]{0,4000})<\/rdf:li>/.exec(block[1]);
  if (!item?.[1]) return null;
  const text = item[1]
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => XML_ENTITIES[name] ?? '')
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (_, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d{1,7});/g, (_, dec: string) => safeCodePoint(Number(dec)))
    .trim();
  return text || null;
}

function safeCodePoint(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

export function readAccessibility(
  r: PdfReader,
  catalog: PDFDict,
  pages: PDFDict[],
  info: PDFDict | undefined,
  signal?: AbortSignal,
  earlier: { document: number; resources: number } = { document: 0, resources: 0 },
): AccessibilityFacts {
  const dangling = (value: PDFObject | undefined): boolean => {
    if (!(value instanceof r.lib.PDFRef)) return false;
    const object = r.context.lookup(value);
    return object === undefined || object instanceof r.lib.PDFInvalidObject;
  };
  const entries = CATALOG_ENTRIES.filter((key) => dangling(catalog.get(r.lib.PDFName.of(key))));
  if (dangling(r.context.trailerInfo.Info)) entries.push('Info');
  entries.sort();

  const pageIndex = new Map<object, number>();
  for (const [index, node] of pages.entries()) pageIndex.set(node, index);
  const beforeStructure = r.missing;
  const root = r.dict(r.get(catalog, 'StructTreeRoot'));
  const structure = root ? readStructure(r, root, pageIndex, signal) : null;
  const structureMisses = r.missing - beforeStructure;

  let title: string | null = null;
  const metadata = r.get(catalog, 'Metadata');
  if (metadata && !r.encrypted) {
    const bytes = r.streamBytes(metadata);
    if (bytes) title = xmpTitle(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  }

  const beforePages = r.missing;
  const tabs = readTabOrder(r, pages);
  const pageMisses = r.missing - beforePages;

  return {
    structure,
    displayDocTitle: r.bool(r.get(r.dict(r.get(catalog, 'ViewerPreferences')), 'DisplayDocTitle')),
    languageDeclared: r.get(catalog, 'Lang') !== undefined,
    titleDeclared: r.get(info, 'Title') !== undefined,
    xmpTitle: title,
    tabs,
    content: r.encrypted ? null : readContent(r, pages, signal),
    unresolved: {
      entries,
      document: earlier.document,
      resources: earlier.resources,
      structure: structureMisses,
      pages: pageMisses,
    },
  };
}
