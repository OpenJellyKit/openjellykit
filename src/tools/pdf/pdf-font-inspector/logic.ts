import {
  formatPageList,
  inspectPdf,
  type FontFact,
  type PdfInspection,
} from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export async function inspectFonts(bytes: Uint8Array, signal?: AbortSignal): Promise<Readout> {
  return buildReadout(await inspectPdf(bytes, { signal }));
}

export function fontType(font: FontFact): string {
  if (font.subtype === 'Type0') {
    const base = font.descendantSubtype === 'CIDFontType2' ? s.typeCidTrueType : s.typeCidCff;
    return font.fontFile === 'OpenType' ? s.typeOpenType(base) : base;
  }
  let base: string;
  switch (font.subtype) {
    case 'Type1':
      base = font.fontFile === 'Type1C' ? s.typeType1C : s.typeType1;
      break;
    case 'MMType1':
      base = s.typeMMType1;
      break;
    case 'TrueType':
      base = s.typeTrueType;
      break;
    case 'Type3':
      return s.typeType3;
    case null:
      return s.typeUnknown;
    default:
      return s.typeOther(font.subtype);
  }
  return font.fontFile === 'OpenType' ? s.typeOpenType(base) : base;
}

export function encodingLabel(font: FontFact): string {
  const encoding = font.encoding;
  if (!encoding) return s.encodingBuiltIn;
  if (encoding.kind === 'named') return encoding.name;
  if (encoding.kind === 'cmap') return encoding.name ?? s.encodingEmbeddedCMap;
  return encoding.base ? s.encodingDifferences(encoding.base) : s.encodingDifferencesNoBase;
}

export function embeddingLabel(font: FontFact): string {
  if (font.embedded) return font.subset ? s.embeddedSubset : s.embeddedFull;
  return font.standard14 ? s.standardFont : s.substituted;
}

/** The table renders every row it gets; past this the page would slow down. */
export const MAX_ROWS = 500;

const displayName = (font: FontFact) => font.baseFont ?? s.unnamed(font.resourceName);

/** Type 3 glyphs are drawings, so a missing map matters only for real font programs. */
const lacksUnicode = (font: FontFact) => !font.toUnicode && font.subtype === 'Type0';

export function buildReadout(result: PdfInspection): Readout {
  const resources = result.resources;
  if (!resources) {
    return {
      summary: { tone: 'warn', text: s.summaryLocked },
      sections: [{ kind: 'note', tone: 'info', text: s.lockedHint }],
    };
  }
  const fonts = [...resources.fonts].sort(
    (a, b) => displayName(a).localeCompare(displayName(b)) || (a.pages[0] ?? 0) - (b.pages[0] ?? 0),
  );
  if (fonts.length === 0) {
    return { summary: { tone: 'info', text: s.summaryNone }, sections: [] };
  }

  const substituted = fonts.filter((font) => !font.embedded && !font.standard14);
  const standard = fonts.filter((font) => !font.embedded && font.standard14);
  const noUnicode = fonts.filter(lacksUnicode);

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.fonts, value: String(fonts.length) },
        { label: s.embedded, value: String(fonts.filter((font) => font.embedded).length) },
        { label: s.subset, value: String(fonts.filter((font) => font.subset).length) },
        { label: s.notEmbedded, value: String(substituted.length + standard.length) },
      ],
    },
    {
      kind: 'table',
      title: s.fonts,
      columns: [s.font, s.type, s.encoding, s.embedding, s.unicode, s.pages],
      rows: fonts
        .slice(0, MAX_ROWS)
        .map((font) => [
          displayName(font),
          fontType(font),
          encodingLabel(font),
          embeddingLabel(font),
          font.toUnicode ? s.yes : s.no,
          formatPageList(font.pages),
        ]),
    },
  ];
  if (substituted.length > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.substitutedNote(substituted.length) });
  }
  if (standard.length > 0) sections.push({ kind: 'note', tone: 'info', text: s.standardNote });
  if (noUnicode.length > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.noUnicodeNote(noUnicode.length) });
  }
  if (fonts.length > MAX_ROWS) {
    sections.push({ kind: 'note', tone: 'info', text: s.rowsCapped(MAX_ROWS, fonts.length) });
  }
  if (resources.truncated) sections.push({ kind: 'note', tone: 'warn', text: s.truncatedNote });
  sections.push({ kind: 'note', tone: 'info', text: s.scopeNote });

  return {
    summary:
      substituted.length > 0
        ? { tone: 'warn', text: s.summaryMissing(fonts.length, substituted.length) }
        : { tone: 'ok', text: s.summaryAllEmbedded(fonts.length) },
    sections,
  };
}
