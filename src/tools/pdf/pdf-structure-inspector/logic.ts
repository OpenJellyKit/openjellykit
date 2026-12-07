import {
  colorModel,
  inspectPdf,
  type ColorModel,
  type EncryptionFacts,
  type PdfInspection,
} from '@/engines/pdf-inspect';
import { formatBytes, formatFixed } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { buildColorsReadout } from './colors';
import { buildFontsReadout } from './fonts';
import type { View } from './options';
import { s } from './strings';
import { buildVersionReadout } from './version';

/** The tables render every row they get; past this the page would slow down. */
export const MAX_ROWS = 300;

export async function inspectStructure(bytes: Uint8Array, signal?: AbortSignal): Promise<Readout> {
  return buildReadout(await inspectPdf(bytes, { signal }));
}

const REPORTS: Record<View, (result: PdfInspection) => Readout> = {
  structure: buildReadout,
  version: buildVersionReadout,
  fonts: buildFontsReadout,
  colors: buildColorsReadout,
};

/** Only the version report can do without the walk through every page's resources. */
const walksResources = (view: View) => view !== 'version';

/** One report on a PDF: the same inspection each of these reports has always been written from. */
export async function inspectView(
  bytes: Uint8Array,
  view: View,
  signal?: AbortSignal,
): Promise<Readout> {
  return REPORTS[view](await inspectPdf(bytes, { resources: walksResources(view), signal }));
}

/**
 * Writes reports on one file at a time and keeps that file's inspection, so that asking for
 * another report on the same file is answered at once instead of by reading it again.
 *
 * `token` names the file: the page gives each file it is handed a number of its own. `read` is
 * only called when the file has to be inspected. A version report asked for first is written
 * from the header and catalog alone, as it always was; the first report that needs the fonts and
 * images then reads the file in full, and every later report, the version's included, is written
 * from that.
 */
export function createInspector(inspect: typeof inspectPdf = inspectPdf) {
  let held: { token: number; full: boolean; result: Promise<PdfInspection> } | null = null;
  return async function report(
    token: number,
    view: View,
    read: () => Promise<Uint8Array>,
  ): Promise<Readout> {
    const full = walksResources(view);
    if (!held || held.token !== token || (full && !held.full)) {
      const result = read().then((bytes) => inspect(bytes, { resources: full }));
      const entry = { token, full, result };
      held = entry;
      // A file that could not be read is not kept: the next report tries again, and one that
      // needs less of the file may succeed.
      result.catch(() => {
        if (held === entry) held = null;
      });
    }
    return REPORTS[view](await held.result);
  };
}

/** Points to "210 × 297 mm (8.27 × 11.69 in)". */
export function pageSizeLabel(widthPt: number, heightPt: number): string {
  const mm = (pt: number) => String(Math.round((pt * 25.4) / 72));
  const inches = (pt: number) => formatFixed(pt / 72, 2);
  return s.pageSizeValue(mm(widthPt), mm(heightPt), inches(widthPt), inches(heightPt));
}

export function encryptionLabel(encryption: EncryptionFacts | null): string {
  if (!encryption) return s.notEncrypted;
  const bits = encryption.keyBits === null ? '?' : String(encryption.keyBits);
  if (encryption.method === 'aes') return s.encryptedAes(bits);
  if (encryption.method === 'rc4') return s.encryptedRc4(bits);
  return s.encryptedOther;
}

const MODEL_ORDER: ColorModel[] = ['rgb', 'cmyk', 'gray', 'spot', 'lab', 'other'];
const MODEL_LABELS: Record<ColorModel, string> = {
  gray: s.modelGray,
  rgb: s.modelRgb,
  cmyk: s.modelCmyk,
  lab: s.modelLab,
  spot: s.modelSpot,
  other: s.modelOther,
};

export function buildReadout(result: PdfInspection): Readout {
  const { header, document, resources } = result;
  if (!document) {
    return {
      summary: { tone: 'warn', text: s.summaryLocked(result.version) },
      sections: [
        {
          kind: 'rows',
          title: s.securitySection,
          rows: [
            { label: s.encryption, value: encryptionLabel(header.encryption) },
            { label: s.fileSize, value: formatBytes(header.byteLength) },
          ],
        },
        { kind: 'note', tone: 'info', text: s.lockedHint },
      ],
    };
  }

  // An encrypted file's strings are ciphertext: a name missing there may be
  // present, just unreadable.
  const absent = (none: string) => (result.encrypted ? s.unreadableEncrypted : none);
  const fonts = resources?.fonts ?? [];
  const images = (resources?.images ?? []).filter((image) => !image.stencilMask);
  const annotations = resources?.annotations ?? [];

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.version, value: result.version },
        { label: s.pages, value: String(document.pageCount) },
        { label: s.fonts, value: String(fonts.length) },
        { label: s.images, value: String(images.length) },
      ],
    },
  ];

  const documentRows: ReadoutRow[] = [];
  // A row that is not set is left out; one encryption hides says so.
  const text = (label: string, value: string | null, hidden = false) => {
    if (value) documentRows.push({ label, value });
    else if (hidden) documentRows.push({ label, value: s.unreadableEncrypted });
  };
  const hidden = document.unreadable;
  text(s.title, document.title, hidden?.title);
  text(s.author, document.author, hidden?.author);
  text(s.creator, document.creator, hidden?.creator);
  text(s.producer, document.producer, hidden?.producer);
  const sizes = document.pageSizes;
  if (sizes.length === 1 && sizes[0]) {
    documentRows.push({ label: s.pageSize, value: pageSizeLabel(sizes[0].width, sizes[0].height) });
  } else if (sizes.length > 1) {
    documentRows.push({
      label: s.pageSize,
      value: s.mixedSizes(sizes.length),
      hint: sizes
        .slice(0, 5)
        .map((size) => s.pageSizeCount(pageSizeLabel(size.width, size.height), size.count))
        .join(s.listJoin),
    });
  }
  documentRows.push({ label: s.fileSize, value: formatBytes(header.byteLength) });
  sections.push({ kind: 'rows', title: s.documentSection, rows: documentRows });

  sections.push({
    kind: 'rows',
    title: s.securitySection,
    rows: [
      {
        label: s.encryption,
        value: encryptionLabel(header.encryption),
        tone: header.encryption?.method === 'rc4' ? 'warn' : 'neutral',
      },
      document.javascript
        ? { label: s.javascript, value: s.javascriptYes, tone: 'warn' }
        : { label: s.javascript, value: s.no },
      {
        label: s.revisions,
        value: String(header.revisions),
        hint: header.revisions > 1 ? s.revisionsHint : undefined,
      },
    ],
  });

  let tagged: string;
  if (document.tagged && document.structureTree) tagged = s.taggedYes;
  else if (document.tagged) tagged = s.taggedPartly;
  else if (document.structureTree) tagged = s.taggedTreeOnly;
  else tagged = s.no;
  const fastWebView = header.linearization
    ? header.linearization.matchesFile
      ? s.yes
      : s.linearizedStale
    : s.no;
  sections.push({
    kind: 'rows',
    title: s.structureSection,
    rows: [
      { label: s.tagged, value: tagged, tone: tagged === s.taggedYes ? 'ok' : 'neutral' },
      {
        label: s.language,
        value:
          document.language ?? (document.unreadable?.language ? s.unreadableEncrypted : s.notSet),
      },
      { label: s.outline, value: String(document.outlineItems) },
      {
        label: s.formFields,
        value: String(document.formFields),
        hint: document.xfa ? s.xfa : undefined,
        tone: document.xfa ? 'warn' : 'neutral',
      },
      { label: s.annotations, value: String(annotations.length) },
      { label: s.attachments, value: String(document.embeddedFiles.length) },
      { label: s.linearized, value: fastWebView },
    ],
  });

  if (fonts.length > 0) {
    const embedded = fonts.filter((font) => font.embedded).length;
    const standard = fonts.filter((font) => !font.embedded && font.standard14).length;
    const missing = fonts.length - embedded - standard;
    sections.push({
      kind: 'rows',
      title: s.fontsSection,
      rows: [
        { label: s.fontsEmbedded, value: String(embedded) },
        { label: s.fontsStandard, value: String(standard) },
        {
          label: s.fontsMissing,
          value: String(missing),
          tone: missing > 0 ? 'warn' : 'neutral',
          hint: missing > 0 ? s.fontsMissingHint : undefined,
        },
      ],
    });
  }

  const modelCounts = new Map<ColorModel, number>();
  for (const image of images) {
    if (!image.colorSpace) continue;
    const model = colorModel(image.colorSpace);
    modelCounts.set(model, (modelCounts.get(model) ?? 0) + 1);
  }
  const intents = document.outputIntents
    .map((intent) => intent.condition ?? intent.profile ?? intent.subtype)
    .filter((value): value is string => value !== null);
  sections.push({
    kind: 'rows',
    title: s.colorSection,
    rows: [
      {
        label: s.imageModels,
        value:
          modelCounts.size > 0
            ? MODEL_ORDER.filter((model) => modelCounts.has(model))
                .map((model) => s.modelCount(MODEL_LABELS[model], modelCounts.get(model) ?? 0))
                .join(s.listJoin)
            : s.none,
      },
      { label: s.outputIntent, value: intents.length > 0 ? intents.join(s.listJoin) : s.none },
    ],
  });

  const { pdfa, pdfx, pdfua } = document.claims;
  // An encrypted file's XMP is ciphertext: a claim may be there, just unreadable.
  const noClaim = document.unreadable?.xmp ? s.unreadableEncrypted : s.noneClaimed;
  sections.push({
    kind: 'rows',
    title: s.standardsSection,
    rows: [
      { label: s.pdfa, value: pdfa ? s.pdfaValue(pdfa) : noClaim },
      {
        label: s.pdfx,
        // PDF/X may also be claimed in the Info dictionary, a string encryption hides.
        value: pdfx ?? (document.unreadable?.pdfx ? s.unreadableEncrypted : s.noneClaimed),
      },
      { label: s.pdfua, value: pdfua ? s.pdfuaValue(pdfua) : noClaim },
    ],
  });
  if (pdfa || pdfx || pdfua) sections.push({ kind: 'note', tone: 'info', text: s.claimsNote });

  if (document.embeddedFiles.length > 0) {
    sections.push({
      kind: 'table',
      title: s.attachmentsTitle,
      columns: [s.fileName, s.fileSizeColumn, s.attachedOn],
      rows: document.embeddedFiles
        .slice(0, MAX_ROWS)
        .map((file) => [
          file.name ?? absent(s.unnamedFile),
          file.size === null ? s.unknownSize : formatBytes(file.size),
          file.page === 0 ? s.documentLevel : s.onPage(file.page),
        ]),
    });
  }

  if (annotations.length > 0) {
    const byType = new Map<string, number>();
    for (const annotation of annotations) {
      byType.set(annotation.subtype, (byType.get(annotation.subtype) ?? 0) + 1);
    }
    sections.push({
      kind: 'table',
      title: s.annotationsTitle,
      columns: [s.annotationType, s.count],
      rows: [...byType.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, MAX_ROWS)
        .map(([type, total]) => [type, String(total)]),
      numeric: [1],
    });
  }

  if (resources?.truncated) sections.push({ kind: 'note', tone: 'warn', text: s.truncatedNote });

  return {
    summary: { tone: 'info', text: s.summary(result.version, document.pageCount) },
    sections,
  };
}
