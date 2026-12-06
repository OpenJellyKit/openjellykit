import { inspectPdf, type EncryptionFacts, type PdfInspection } from '@/engines/pdf-inspect';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export async function checkVersion(bytes: Uint8Array, signal?: AbortSignal): Promise<Readout> {
  return buildReadout(await inspectPdf(bytes, { resources: false, signal }));
}

const yesNo = (value: boolean) => (value ? s.yes : s.no);

export function methodLabel(encryption: EncryptionFacts): string {
  const bits = encryption.keyBits === null ? '?' : String(encryption.keyBits);
  switch (encryption.method) {
    case 'aes':
      return s.aes(bits);
    case 'rc4':
      return s.rc4(bits);
    case 'none':
      return s.noCipher;
    default:
      return s.unknownMethod;
  }
}

function encryptionSections(encryption: EncryptionFacts): ReadoutSection[] {
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      title: s.encryptionSection,
      rows: [
        {
          label: s.method,
          value: methodLabel(encryption),
          tone: encryption.method === 'rc4' ? 'warn' : 'neutral',
        },
        {
          label: s.handler,
          value:
            encryption.filter === 'Standard' ? s.passwordHandler : (encryption.filter ?? s.unknown),
          mono: encryption.filter !== 'Standard',
        },
      ],
    },
  ];
  if (encryption.method === 'rc4') sections.push({ kind: 'note', tone: 'warn', text: s.rc4Weak });
  const p = encryption.permissions;
  if (p) {
    const row = (label: string, value: boolean | null): ReadoutRow[] =>
      value === null
        ? []
        : [{ label, value: value ? s.allowed : s.notAllowed, tone: value ? 'ok' : 'warn' }];
    sections.push({
      kind: 'rows',
      title: s.permissionsSection,
      rows: [
        ...row(s.printing, p.print),
        ...row(s.printHighQuality, p.print ? p.printHighQuality : null),
        ...row(s.modifying, p.modify),
        ...row(s.copying, p.copy),
        ...row(s.annotating, p.annotate),
        ...row(s.fillingForms, p.fillForms),
        ...row(s.accessibility, p.accessibility),
        ...row(s.assembling, p.assemble),
      ],
    });
    sections.push({ kind: 'note', tone: 'info', text: s.permissionsNote });
  }
  if (!encryption.encryptsMetadata) {
    sections.push({ kind: 'note', tone: 'info', text: s.metadataLeftOpen });
  }
  return sections;
}

export function buildReadout(result: PdfInspection): Readout {
  const { header, document } = result;
  const linearization = header.linearization;
  const fastWebView = linearization?.matchesFile === true;

  const versionRows: ReadoutRow[] = [
    { label: s.headerVersion, value: `%PDF-${header.version}`, mono: true },
  ];
  if (result.version !== header.version) {
    versionRows.push({
      label: s.catalogVersion,
      value: result.version,
      mono: true,
      hint: s.catalogVersionHint,
    });
  }
  if (header.headerOffset > 0) {
    versionRows.push({
      label: s.bytesBeforeHeader,
      value: String(header.headerOffset),
      tone: 'warn',
      hint: s.bytesBeforeHeaderHint,
    });
  }
  versionRows.push({
    label: s.revisions,
    value: String(header.revisions),
    hint: header.revisions > 1 ? s.revisionsHint(header.revisions - 1) : undefined,
  });
  versionRows.push({ label: s.fileSize, value: formatBytes(header.byteLength) });

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.version, value: result.version },
        { label: s.encrypted, value: yesNo(result.encrypted) },
        {
          label: s.tagged,
          value: document ? yesNo(document.tagged && document.structureTree) : s.unknown,
        },
        { label: s.fastWebView, value: yesNo(fastWebView) },
      ],
    },
    { kind: 'rows', title: s.versionSection, rows: versionRows },
  ];

  if (header.encryption) sections.push(...encryptionSections(header.encryption));
  else {
    sections.push({
      kind: 'rows',
      title: s.encryptionSection,
      rows: [{ label: s.encrypted, value: s.notEncrypted }],
    });
  }

  if (document) {
    let tagged: ReadoutRow;
    if (document.tagged && document.structureTree) {
      tagged = { label: s.tagged, value: s.taggedYes, tone: 'ok' };
    } else if (document.tagged) {
      tagged = { label: s.tagged, value: s.taggedMarkedOnly, tone: 'warn' };
    } else if (document.structureTree) {
      tagged = { label: s.tagged, value: s.taggedTreeOnly, tone: 'warn' };
    } else {
      tagged = { label: s.tagged, value: s.taggedNo, tone: 'warn', hint: s.taggedNoHint };
    }
    sections.push({
      kind: 'rows',
      title: s.accessibilitySection,
      rows: [
        tagged,
        {
          label: s.language,
          value:
            document.language ?? (document.unreadable?.language ? s.unreadableEncrypted : s.notSet),
        },
      ],
    });
    if (document.suspectTags) sections.push({ kind: 'note', tone: 'warn', text: s.suspects });
  } else {
    sections.push({ kind: 'note', tone: 'info', text: s.lockedNote });
  }

  const webRows: ReadoutRow[] = [];
  if (!linearization) webRows.push({ label: s.linearized, value: s.linearizedNo });
  else if (fastWebView) webRows.push({ label: s.linearized, value: s.linearizedYes, tone: 'ok' });
  else webRows.push({ label: s.linearized, value: s.linearizedStale, tone: 'warn' });
  if (linearization?.pageCount != null) {
    webRows.push({ label: s.pagesDeclared, value: String(linearization.pageCount) });
  }
  sections.push({ kind: 'rows', title: s.webSection, rows: webRows });

  if (document) {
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
  }

  return {
    summary: {
      tone: 'info',
      text: result.encrypted ? s.summaryEncrypted(result.version) : s.summary(result.version),
    },
    sections,
  };
}
