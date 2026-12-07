import { inspectPdf, type EncryptionFacts, type PdfInspection } from '@/engines/pdf-inspect';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export async function checkVersion(bytes: Uint8Array, signal?: AbortSignal): Promise<Readout> {
  return buildVersionReadout(await inspectPdf(bytes, { resources: false, signal }));
}

const yesNo = (value: boolean) => (value ? s.versionYes : s.versionNo);

export function methodLabel(encryption: EncryptionFacts): string {
  const bits = encryption.keyBits === null ? '?' : String(encryption.keyBits);
  switch (encryption.method) {
    case 'aes':
      return s.versionAes(bits);
    case 'rc4':
      return s.versionRc4(bits);
    case 'none':
      return s.versionNoCipher;
    default:
      return s.versionUnknownMethod;
  }
}

function encryptionSections(encryption: EncryptionFacts): ReadoutSection[] {
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      title: s.versionEncryptionSection,
      rows: [
        {
          label: s.versionMethod,
          value: methodLabel(encryption),
          tone: encryption.method === 'rc4' ? 'warn' : 'neutral',
        },
        {
          label: s.versionHandler,
          value:
            encryption.filter === 'Standard'
              ? s.versionPasswordHandler
              : (encryption.filter ?? s.versionUnknown),
          mono: encryption.filter !== 'Standard',
        },
      ],
    },
  ];
  if (encryption.method === 'rc4')
    sections.push({ kind: 'note', tone: 'warn', text: s.versionRc4Weak });
  const p = encryption.permissions;
  if (p) {
    const row = (label: string, value: boolean | null): ReadoutRow[] =>
      value === null
        ? []
        : [
            {
              label,
              value: value ? s.versionAllowed : s.versionNotAllowed,
              tone: value ? 'ok' : 'warn',
            },
          ];
    sections.push({
      kind: 'rows',
      title: s.versionPermissionsSection,
      rows: [
        ...row(s.versionPrinting, p.print),
        ...row(s.versionPrintHighQuality, p.print ? p.printHighQuality : null),
        ...row(s.versionModifying, p.modify),
        ...row(s.versionCopying, p.copy),
        ...row(s.versionAnnotating, p.annotate),
        ...row(s.versionFillingForms, p.fillForms),
        ...row(s.versionAccessibility, p.accessibility),
        ...row(s.versionAssembling, p.assemble),
      ],
    });
    sections.push({ kind: 'note', tone: 'info', text: s.versionPermissionsNote });
  }
  if (!encryption.encryptsMetadata) {
    sections.push({ kind: 'note', tone: 'info', text: s.versionMetadataLeftOpen });
  }
  return sections;
}

export function buildVersionReadout(result: PdfInspection): Readout {
  const { header, document } = result;
  const linearization = header.linearization;
  const fastWebView = linearization?.matchesFile === true;

  const versionRows: ReadoutRow[] = [
    { label: s.versionHeaderVersion, value: `%PDF-${header.version}`, mono: true },
  ];
  if (result.version !== header.version) {
    versionRows.push({
      label: s.versionCatalogVersion,
      value: result.version,
      mono: true,
      hint: s.versionCatalogVersionHint,
    });
  }
  if (header.headerOffset > 0) {
    versionRows.push({
      label: s.versionBytesBeforeHeader,
      value: String(header.headerOffset),
      tone: 'warn',
      hint: s.versionBytesBeforeHeaderHint,
    });
  }
  versionRows.push({
    label: s.versionRevisions,
    value: String(header.revisions),
    hint: header.revisions > 1 ? s.versionRevisionsHint(header.revisions - 1) : undefined,
  });
  versionRows.push({ label: s.versionFileSize, value: formatBytes(header.byteLength) });

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.versionVersion, value: result.version },
        { label: s.versionEncrypted, value: yesNo(result.encrypted) },
        {
          label: s.versionTagged,
          value: document ? yesNo(document.tagged && document.structureTree) : s.versionUnknown,
        },
        { label: s.versionFastWebView, value: yesNo(fastWebView) },
      ],
    },
    { kind: 'rows', title: s.versionVersionSection, rows: versionRows },
  ];

  if (header.encryption) sections.push(...encryptionSections(header.encryption));
  else {
    sections.push({
      kind: 'rows',
      title: s.versionEncryptionSection,
      rows: [{ label: s.versionEncrypted, value: s.versionNotEncrypted }],
    });
  }

  if (document) {
    let tagged: ReadoutRow;
    if (document.tagged && document.structureTree) {
      tagged = { label: s.versionTagged, value: s.versionTaggedYes, tone: 'ok' };
    } else if (document.tagged) {
      tagged = { label: s.versionTagged, value: s.versionTaggedMarkedOnly, tone: 'warn' };
    } else if (document.structureTree) {
      tagged = { label: s.versionTagged, value: s.versionTaggedTreeOnly, tone: 'warn' };
    } else {
      tagged = {
        label: s.versionTagged,
        value: s.versionTaggedNo,
        tone: 'warn',
        hint: s.versionTaggedNoHint,
      };
    }
    sections.push({
      kind: 'rows',
      title: s.versionAccessibilitySection,
      rows: [
        tagged,
        {
          label: s.versionLanguage,
          value:
            document.language ??
            (document.unreadable?.language ? s.versionUnreadableEncrypted : s.versionNotSet),
        },
      ],
    });
    if (document.suspectTags)
      sections.push({ kind: 'note', tone: 'warn', text: s.versionSuspects });
  } else {
    sections.push({ kind: 'note', tone: 'info', text: s.versionLockedNote });
  }

  const webRows: ReadoutRow[] = [];
  if (!linearization) webRows.push({ label: s.versionLinearized, value: s.versionLinearizedNo });
  else if (fastWebView)
    webRows.push({ label: s.versionLinearized, value: s.versionLinearizedYes, tone: 'ok' });
  else webRows.push({ label: s.versionLinearized, value: s.versionLinearizedStale, tone: 'warn' });
  if (linearization?.pageCount != null) {
    webRows.push({ label: s.versionPagesDeclared, value: String(linearization.pageCount) });
  }
  sections.push({ kind: 'rows', title: s.versionWebSection, rows: webRows });

  if (document) {
    const { pdfa, pdfx, pdfua } = document.claims;
    // An encrypted file's XMP is ciphertext: a claim may be there, just unreadable.
    const noClaim = document.unreadable?.xmp ? s.versionUnreadableEncrypted : s.versionNoneClaimed;
    sections.push({
      kind: 'rows',
      title: s.versionStandardsSection,
      rows: [
        { label: s.versionPdfa, value: pdfa ? s.versionPdfaValue(pdfa) : noClaim },
        {
          label: s.versionPdfx,
          // PDF/X may also be claimed in the Info dictionary, a string encryption hides.
          value:
            pdfx ??
            (document.unreadable?.pdfx ? s.versionUnreadableEncrypted : s.versionNoneClaimed),
        },
        { label: s.versionPdfua, value: pdfua ? s.versionPdfuaValue(pdfua) : noClaim },
      ],
    });
    if (pdfa || pdfx || pdfua)
      sections.push({ kind: 'note', tone: 'info', text: s.versionClaimsNote });
  }

  return {
    summary: {
      tone: 'info',
      text: result.encrypted
        ? s.versionSummaryEncrypted(result.version)
        : s.versionSummary(result.version),
    },
    sections,
  };
}
