/**
 * PDF inspection engine: reports what a PDF is made of without changing it.
 * See README.md for the API and its limits.
 *
 * pdf-lib is imported inside `inspectPdf`, so importing this module costs a
 * page nothing until a PDF is inspected.
 */
import type * as PdfLib from 'pdf-lib';
import { pageNodes } from '@/engines/pdf-geometry';
import { ToolError } from '@/lib/errors';
import { readAccessibility, type AccessibilityFacts } from './accessibility';
import { PdfReader, readDocument, ResourceWalker } from './document';
import type { ColorSpaceFact, DocumentFacts, ResourceFacts } from './document';
import { readPdfHeader, type HeaderFacts } from './header';
import { s } from './strings';

export { readPdfHeader } from './header';
export type {
  EncryptionFacts,
  EncryptionMethod,
  HeaderFacts,
  Linearization,
  Permissions,
} from './header';
export type {
  AnnotationFact,
  ColorSpaceFact,
  ColorSpaceSource,
  ColorSpaceUse,
  DocumentFacts,
  EmbeddedFileFact,
  FontEncoding,
  FontFact,
  ImageFact,
  OutputIntentFact,
  ResourceFacts,
} from './document';
export { LIMITS } from './document';
export { ACCESSIBILITY_LIMITS } from './accessibility';
export type {
  AccessibilityFacts,
  ContentFacts,
  HeadingFact,
  StructureFacts,
  TabOrderFacts,
  UnresolvedFacts,
} from './accessibility';
export { iccProfileName } from './icc';

export type PdfInspection = {
  header: HeaderFacts;
  /** True when the file has an encryption dictionary. */
  encrypted: boolean;
  /** The effective version: the later of the header and the catalog's `/Version`. */
  version: string;
  /** Null when the file is encrypted in a way that hides its objects from a parser without the password. */
  document: DocumentFacts | null;
  /** Null when not asked for, or when `document` is null. */
  resources: ResourceFacts | null;
};

export type InspectOptions = {
  /** Walk every page's resources (fonts, images, color spaces, annotations). Default true. */
  resources?: boolean;
  signal?: AbortSignal;
};

function laterVersion(a: string, b: string | null): string {
  if (!b) return a;
  const [aMajor = 0, aMinor = 0] = a.split('.').map(Number);
  const [bMajor = 0, bMinor = 0] = b.split('.').map(Number);
  return bMajor > aMajor || (bMajor === aMajor && bMinor > aMinor) ? b : a;
}

type Parsed = {
  reader: PdfReader;
  catalog: PdfLib.PDFDict;
  nodes: PdfLib.PDFDict[];
  info: PdfLib.PDFDict | undefined;
  /** References that did not resolve while reading the document, then the resources. */
  misses: { document: number; resources: number };
};

/** Opens the file once for `inspectPdf` and `inspectAccessibility`. */
async function open(
  bytes: Uint8Array,
  options: InspectOptions,
): Promise<{ inspection: PdfInspection; parsed: Parsed | null }> {
  const { signal } = options;
  let header = readPdfHeader(bytes);
  const lib = await import('pdf-lib');
  signal?.throwIfAborted();

  let loaded: Awaited<ReturnType<typeof lib.PDFDocument.load>>;
  let nodes: ReturnType<typeof pageNodes>;
  try {
    loaded = await lib.PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
    nodes = pageNodes(lib, loaded);
  } catch (cause) {
    if (header.encryption) {
      return {
        inspection: {
          header,
          encrypted: true,
          version: header.version,
          document: null,
          resources: null,
        },
        parsed: null,
      };
    }
    throw new ToolError(s.couldNotRead, { detail: s.tryRepair, cause });
  }
  signal?.throwIfAborted();

  // The byte scan also matches "/Encrypt" inside an uncompressed string or
  // stream; once the file is parsed, its trailer is the authority.
  if (header.encryption && loaded.context.trailerInfo.Encrypt === undefined) {
    header = { ...header, encryption: null };
  }
  const encrypted = header.encryption !== null || loaded.isEncrypted;
  const reader = new PdfReader(lib, loaded.context, encrypted);
  const info = reader.dict(loaded.context.trailerInfo.Info);
  const document = readDocument(reader, loaded.catalog, nodes, info);
  const documentMisses = reader.missing;

  let resources: ResourceFacts | null = null;
  if (options.resources !== false) {
    const walker = new ResourceWalker(reader);
    for (const [index, node] of nodes.entries()) {
      if (index % 50 === 0) signal?.throwIfAborted();
      if (reader.truncated) break;
      walker.walkPage(node, index + 1);
    }
    resources = walker.result();
    document.embeddedFiles.push(...walker.attachments);
  }

  return {
    inspection: {
      header,
      encrypted,
      version: laterVersion(header.version, document.catalogVersion),
      document,
      resources,
    },
    parsed: {
      reader,
      catalog: loaded.catalog,
      nodes,
      info,
      misses: { document: documentMisses, resources: reader.missing - documentMisses },
    },
  };
}

/**
 * Inspects a PDF. Throws a ToolError when the bytes are not a PDF, or when an
 * unencrypted file is too damaged to parse. An encrypted file always gives at
 * least its header facts.
 */
export async function inspectPdf(
  bytes: Uint8Array,
  options: InspectOptions = {},
): Promise<PdfInspection> {
  return (await open(bytes, options)).inspection;
}

export type AccessibilityInspection = PdfInspection & {
  /** Null when `document` is null: the file is encrypted and its objects are hidden. */
  accessibility: AccessibilityFacts | null;
};

/**
 * Everything `inspectPdf` reports, plus the facts assistive technology
 * depends on: the structure tree, tab order, title display and how the
 * content streams are tagged. Same errors as `inspectPdf`.
 */
export async function inspectAccessibility(
  bytes: Uint8Array,
  options: InspectOptions = {},
): Promise<AccessibilityInspection> {
  const { inspection, parsed } = await open(bytes, options);
  if (!parsed) return { ...inspection, accessibility: null };
  const { reader, catalog, nodes, info, misses } = parsed;
  return {
    ...inspection,
    accessibility: readAccessibility(reader, catalog, nodes, info, options.signal, misses),
  };
}

export type ColorModel = 'gray' | 'rgb' | 'cmyk' | 'lab' | 'spot' | 'other';

/**
 * The color model a space resolves to for print: Indexed and Pattern by their
 * base, ICC by its component count, Separation and DeviceN as spot.
 */
export function colorModel(fact: ColorSpaceFact): ColorModel {
  switch (fact.family) {
    case 'DeviceGray':
    case 'CalGray':
      return 'gray';
    case 'DeviceRGB':
    case 'CalRGB':
      return 'rgb';
    case 'DeviceCMYK':
      return 'cmyk';
    case 'Lab':
      return 'lab';
    case 'Separation':
    case 'DeviceN':
      return 'spot';
    case 'ICCBased':
      if (fact.components === 1) return 'gray';
      if (fact.components === 3) return fact.base?.family === 'Lab' ? 'lab' : 'rgb';
      if (fact.components === 4) return 'cmyk';
      return 'other';
    case 'Indexed':
    case 'Pattern':
      return fact.base ? colorModel(fact.base) : 'other';
    default:
      return 'other';
  }
}

/** 1-based pages as compact ranges: [1, 2, 3, 7, 9, 10] to "1–3, 7, 9–10". */
export function formatPageList(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === (sorted[j] as number) + 1) j += 1;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]}–${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(', ');
}
