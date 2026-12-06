import { formatDump, toHex } from '@/engines/hex-dump';
import { extensionOf } from '@/lib/files';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { readFacts, utcDate } from './metadata';
import type { Options } from './options';
import { compareExtension, detectType, type Detected, type Kind, type Verdict } from './signatures';
import { s } from './strings';

/** How much of the file is read: enough for every signature and most headers, whatever the size. */
export const HEAD_BYTES = 256 * 1024;
export const TAIL_BYTES = 64 * 1024;
const PREVIEW_BYTES = 64;

export type FileFacts = {
  name: string;
  size: number;
  /** Milliseconds since 1970, as `File.lastModified` gives it; 0 or less when unknown. */
  lastModified: number;
  /** The MIME type the browser guessed, usually from the name; may be empty. */
  browserType: string;
};

const KIND_LABEL: Record<Kind, string> = {
  image: s.kindImage,
  audio: s.kindAudio,
  video: s.kindVideo,
  archive: s.kindArchive,
  document: s.kindDocument,
  font: s.kindFont,
  executable: s.kindExecutable,
  database: s.kindDatabase,
  text: s.kindText,
  data: s.kindData,
};

const VERDICT_LABEL: Record<Verdict, string> = {
  match: s.verdictLabelMatch,
  related: s.verdictLabelRelated,
  mismatch: s.verdictLabelMismatch,
  unknown: s.verdictLabelUnknown,
  noExtension: s.verdictLabelNoExtension,
};

const VERDICT_TONE: Record<Verdict, Tone> = {
  match: 'ok',
  related: 'info',
  mismatch: 'warn',
  unknown: 'neutral',
  noExtension: 'info',
};

export type Identification = { detected: Detected | null; ext: string; verdict: Verdict };

/** What the bytes say the file is, and whether the name agrees. */
export function identify(
  name: string,
  head: Uint8Array,
  tail: Uint8Array,
  size: number,
): Identification {
  const detected = detectType(head, tail, head.length >= size);
  const ext = extensionOf(name);
  return { detected, ext, verdict: compareExtension(ext, detected) };
}

function summaryText({ detected, ext, verdict }: Identification): string {
  if (!detected) return s.verdictUnknown;
  switch (verdict) {
    case 'match':
      return s.verdictMatch(detected.name, ext);
    case 'related':
      return s.verdictRelated(detected.name, ext);
    case 'mismatch':
      return s.verdictMismatch(detected.name, ext);
    case 'noExtension':
      return s.verdictNoExtension(detected.name);
    default:
      return s.verdictUnknown;
  }
}

function identificationRows(id: Identification, browserType: string): ReadoutRow[] {
  const { detected, ext, verdict } = id;
  return [
    detected
      ? { label: s.detectedFormat, value: detected.name }
      : { label: s.detectedFormat, value: s.notRecognised, tone: 'warn' as const },
    ...(detected
      ? [
          { label: s.kind, value: KIND_LABEL[detected.kind] },
          { label: s.mimeByContent, value: detected.mime, mono: true, copy: true },
          {
            label: s.usualExtensions,
            value: detected.exts.map((e) => `.${e}`).join(' '),
            mono: true,
          },
        ]
      : []),
    { label: s.extensionOnFile, value: ext ? `.${ext}` : s.none, mono: Boolean(ext) },
    { label: s.verdict, value: VERDICT_LABEL[verdict], tone: VERDICT_TONE[verdict] },
    { label: s.browserType, value: browserType || s.none, mono: Boolean(browserType) },
  ];
}

/**
 * The report for one file. `head` is its first bytes (up to HEAD_BYTES) and
 * `tail` its last (up to TAIL_BYTES); for a small file they overlap or are equal.
 */
export function inspectFile(
  file: FileFacts,
  head: Uint8Array,
  tail: Uint8Array,
  options: Options,
): Readout {
  if (file.size === 0 || head.length === 0) {
    return { summary: { tone: 'neutral', text: s.emptyFile }, sections: [] };
  }
  const id = identify(file.name, head, tail, file.size);
  const summary = { tone: VERDICT_TONE[id.verdict], text: summaryText(id) };
  const sections: ReadoutSection[] = [
    { kind: 'rows', title: s.identification, rows: identificationRows(id, file.browserType) },
  ];

  if (options.view === 'type') {
    sections.push({ kind: 'code', title: s.signatureBytes, text: toHex(head.subarray(0, 16)) });
    return { summary, sections };
  }

  sections.push({
    kind: 'rows',
    title: s.fileSection,
    rows: [
      { label: s.name, value: file.name, copy: true },
      {
        label: s.size,
        value: s.sizeValue(formatBytes(file.size), formatNumber(file.size, 0)),
      },
      {
        label: s.lastModified,
        value: file.lastModified > 0 ? utcDate(file.lastModified) : s.lastModifiedUnknown,
      },
    ],
  });

  const facts = id.detected ? readFacts(id.detected, head, tail, file.size) : [];
  if (facts.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.details,
      rows: facts.map((fact) => ({ label: fact.label, value: fact.value })),
    });
  }

  const preview = head.subarray(0, PREVIEW_BYTES);
  sections.push({ kind: 'code', title: s.headerBytes(preview.length), text: formatDump(preview) });
  return { summary, sections };
}
