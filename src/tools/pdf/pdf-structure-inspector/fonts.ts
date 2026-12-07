import {
  formatPageList,
  inspectPdf,
  type FontFact,
  type PdfInspection,
} from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export async function inspectFonts(bytes: Uint8Array, signal?: AbortSignal): Promise<Readout> {
  return buildFontsReadout(await inspectPdf(bytes, { signal }));
}

export function fontType(font: FontFact): string {
  if (font.subtype === 'Type0') {
    const base =
      font.descendantSubtype === 'CIDFontType2' ? s.fontListTypeCidTrueType : s.fontListTypeCidCff;
    return font.fontFile === 'OpenType' ? s.fontListTypeOpenType(base) : base;
  }
  let base: string;
  switch (font.subtype) {
    case 'Type1':
      base = font.fontFile === 'Type1C' ? s.fontListTypeType1C : s.fontListTypeType1;
      break;
    case 'MMType1':
      base = s.fontListTypeMMType1;
      break;
    case 'TrueType':
      base = s.fontListTypeTrueType;
      break;
    case 'Type3':
      return s.fontListTypeType3;
    case null:
      return s.fontListTypeUnknown;
    default:
      return s.fontListTypeOther(font.subtype);
  }
  return font.fontFile === 'OpenType' ? s.fontListTypeOpenType(base) : base;
}

export function encodingLabel(font: FontFact): string {
  const encoding = font.encoding;
  if (!encoding) return s.fontListEncodingBuiltIn;
  if (encoding.kind === 'named') return encoding.name;
  if (encoding.kind === 'cmap') return encoding.name ?? s.fontListEncodingEmbeddedCMap;
  return encoding.base
    ? s.fontListEncodingDifferences(encoding.base)
    : s.fontListEncodingDifferencesNoBase;
}

export function embeddingLabel(font: FontFact): string {
  if (font.embedded) return font.subset ? s.fontListEmbeddedSubset : s.fontListEmbeddedFull;
  return font.standard14 ? s.fontListStandardFont : s.fontListSubstituted;
}

/** The table renders every row it gets; past this the page would slow down. */
export const MAX_FONT_ROWS = 500;

const displayName = (font: FontFact) => font.baseFont ?? s.fontListUnnamed(font.resourceName);

/** Type 3 glyphs are drawings, so a missing map matters only for real font programs. */
const lacksUnicode = (font: FontFact) => !font.toUnicode && font.subtype === 'Type0';

export function buildFontsReadout(result: PdfInspection): Readout {
  const resources = result.resources;
  if (!resources) {
    return {
      summary: { tone: 'warn', text: s.fontListSummaryLocked },
      sections: [{ kind: 'note', tone: 'info', text: s.fontListLockedHint }],
    };
  }
  const fonts = [...resources.fonts].sort(
    (a, b) => displayName(a).localeCompare(displayName(b)) || (a.pages[0] ?? 0) - (b.pages[0] ?? 0),
  );
  if (fonts.length === 0) {
    return { summary: { tone: 'info', text: s.fontListSummaryNone }, sections: [] };
  }

  const substituted = fonts.filter((font) => !font.embedded && !font.standard14);
  const standard = fonts.filter((font) => !font.embedded && font.standard14);
  const noUnicode = fonts.filter(lacksUnicode);

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.fontListFonts, value: String(fonts.length) },
        { label: s.fontListEmbedded, value: String(fonts.filter((font) => font.embedded).length) },
        { label: s.fontListSubset, value: String(fonts.filter((font) => font.subset).length) },
        { label: s.fontListNotEmbedded, value: String(substituted.length + standard.length) },
      ],
    },
    {
      kind: 'table',
      title: s.fontListFonts,
      columns: [
        s.fontListFont,
        s.fontListType,
        s.fontListEncoding,
        s.fontListEmbedding,
        s.fontListUnicode,
        s.fontListPages,
      ],
      rows: fonts
        .slice(0, MAX_FONT_ROWS)
        .map((font) => [
          displayName(font),
          fontType(font),
          encodingLabel(font),
          embeddingLabel(font),
          font.toUnicode ? s.fontListYes : s.fontListNo,
          formatPageList(font.pages),
        ]),
    },
  ];
  if (substituted.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.fontListSubstitutedNote(substituted.length),
    });
  }
  if (standard.length > 0)
    sections.push({ kind: 'note', tone: 'info', text: s.fontListStandardNote });
  if (noUnicode.length > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.fontListNoUnicodeNote(noUnicode.length) });
  }
  if (fonts.length > MAX_FONT_ROWS) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.fontListRowsCapped(MAX_FONT_ROWS, fonts.length),
    });
  }
  if (resources.truncated)
    sections.push({ kind: 'note', tone: 'warn', text: s.fontListTruncatedNote });
  sections.push({ kind: 'note', tone: 'info', text: s.fontListScopeNote });

  return {
    summary:
      substituted.length > 0
        ? { tone: 'warn', text: s.fontListSummaryMissing(fonts.length, substituted.length) }
        : { tone: 'ok', text: s.fontListSummaryAllEmbedded(fonts.length) },
    sections,
  };
}
