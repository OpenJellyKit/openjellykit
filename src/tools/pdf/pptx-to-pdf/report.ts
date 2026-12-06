import { FEATURES, type Feature } from '@/engines/pptx-slides';
import { baseName } from '@/lib/files';
import type { Readout } from '@/lib/readout';
import type { Conversion } from './logic';
import { s } from './strings';

/*
 * The words around a finished conversion. Kept apart from logic.ts so the
 * page loads only this, and the reader and drawing code load in the worker.
 */

/** Slide numbers as short ranges: 1, 2, 3, 5 → "1–3, 5". */
export function slideRanges(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    const first = sorted[index] as number;
    let last = first;
    while (sorted[index + 1] === last + 1) {
      index += 1;
      last = sorted[index] as number;
    }
    parts.push(last === first ? String(first) : s.range(first, last));
    index += 1;
  }
  return s.list(parts);
}

const LABELS: Record<Feature, (count: number) => string> = {
  chart: s.chart,
  smartArt: s.smartArt,
  gradientFill: s.gradientFill,
  patternFill: s.patternFill,
  wordArt: s.wordArt,
  shadow: s.shadow,
  effect: s.effect,
  animation: s.animation,
  transition: s.transition,
  video: s.video,
  audio: s.audio,
  equation: s.equation,
  vectorPicture: s.vectorPicture,
  otherPicture: s.otherPicture,
  linkedPicture: s.linkedPicture,
  damagedPicture: s.damagedPicture,
  embeddedObject: s.embeddedObject,
  unsupportedShape: s.unsupportedShape,
  tableStyle: s.tableStyle,
  embeddedFont: s.embeddedFont,
};

/** What was converted, and every kind of content left out or drawn differently, by slide. */
export function reportReadout(conversion: Conversion): Readout {
  const rows: string[][] = [];
  for (const feature of FEATURES) {
    let total = conversion.deck[feature] ?? 0;
    const where: number[] = [];
    for (const report of conversion.slides) {
      const found = report.features[feature] ?? 0;
      if (found > 0) {
        total += found;
        where.push(report.slide);
      }
    }
    if (total === 0) continue;
    rows.push([LABELS[feature](total), where.length > 0 ? slideRanges(where) : s.wholeDeck]);
  }
  const sections: Readout['sections'] = [];
  if (conversion.missing.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.missingCharacters(s.list(conversion.missing)),
    });
  }
  if (rows.length > 0) {
    sections.push(
      { kind: 'note', tone: 'info', text: s.someLeftOut },
      { kind: 'table', title: s.reportTitle, columns: [s.reportWhat, s.reportWhere], rows },
    );
  } else if (conversion.missing.length === 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.allDrawn });
  }
  return {
    summary: {
      tone: sections.some((section) => section.kind !== 'note' || section.tone === 'warn')
        ? 'warn'
        : 'ok',
      text: s.summary(conversion.converted, conversion.pages, conversion.bytes.byteLength),
    },
    sections,
  };
}

export function pdfName(name: string): string {
  return `${baseName(name)}.pdf`;
}
