import { matchPaper, orientationOf, pointsToInches, pointsToMm } from '@/engines/paper-size';
import type { Box, PageGeometry, PdfGeometry } from '@/engines/pdf-geometry';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Most pages listed one by one; the summary always covers every page. */
export const MAX_TABLE_ROWS = 1000;

type Unit = Options['boxUnit'];

const DECIMALS: Record<Unit, number> = { pt: 2, mm: 1, in: 2 };

function inUnit(points: number, unit: Unit): number {
  if (unit === 'mm') return pointsToMm(points);
  if (unit === 'in') return pointsToInches(points);
  return points;
}

/** "595.28 × 841.89" in the unit, rounded for that unit. */
export function formatSize(width: number, height: number, unit: Unit): string {
  const decimals = DECIMALS[unit];
  return s.dimensions(
    formatNumber(inUnit(width, unit), decimals),
    formatNumber(inUnit(height, unit), decimals),
  );
}

/** "A4", or "Custom, near A4 (3.2 mm off)", or "Custom". */
export function paperLabel(width: number, height: number): string {
  const match = matchPaper(width, height);
  if (match.size && match.exact) return match.size.name;
  // Within a couple of centimetres the nearest name still helps.
  if (match.size && match.offByMm <= 25) {
    return s.nearPaper(match.size.name, formatNumber(match.offByMm, 1));
  }
  return s.custom;
}

const ORIENTATION_LABEL = {
  portrait: s.portrait,
  landscape: s.landscape,
  square: s.square,
} as const;

function boxCell(box: Box | null, unit: Unit): string {
  return box ? formatSize(box.width, box.height, unit) : s.notSet;
}

/** A key that treats sizes within a hundredth of a point as the same. */
function sizeKey(page: PageGeometry): string {
  return `${Math.round(page.width * 100)}x${Math.round(page.height * 100)}`;
}

/** The report: the sizes found, then every page, then every page's boxes. */
export function dimensionsReadout(geometry: PdfGeometry, options: Options): Readout {
  const { pages } = geometry;
  const counts = new Map<string, { page: PageGeometry; count: number }>();
  const orientations = { portrait: 0, landscape: 0, square: 0 };
  for (const page of pages) {
    const key = sizeKey(page);
    const entry = counts.get(key);
    if (entry) entry.count += 1;
    else counts.set(key, { page, count: 1 });
    orientations[orientationOf(page.width, page.height)] += 1;
  }
  let common: { page: PageGeometry; count: number } | undefined;
  for (const entry of counts.values()) if (!common || entry.count > common.count) common = entry;
  const describe = (page: PageGeometry) =>
    s.sizeWithOrientation(
      paperLabel(page.width, page.height),
      orientationOf(page.width, page.height),
    );

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.pages, value: formatNumber(pages.length, 0) },
        {
          label: s.commonSize,
          value: common ? describe(common.page) : s.custom,
          hint: common ? formatSize(common.page.width, common.page.height, 'mm') : undefined,
        },
        { label: s.distinctSizes, value: formatNumber(counts.size, 0) },
        {
          label: s.orientations,
          value: s.orientationMix(
            orientations.portrait,
            orientations.landscape,
            orientations.square,
          ),
        },
      ],
    },
  ];
  if (geometry.encrypted) sections.push({ kind: 'note', tone: 'info', text: s.encryptedNote });
  if (pages.some((page) => page.userUnit !== 1)) {
    sections.push({ kind: 'note', tone: 'info', text: s.userUnitNote });
  }
  const shown = pages.slice(0, MAX_TABLE_ROWS);
  sections.push({
    kind: 'table',
    title: s.pageTable,
    columns: [s.page, s.sizePt, s.sizeMm, s.sizeIn, s.paper, s.orientation, s.rotation],
    rows: shown.map((page) => [
      String(page.number),
      formatSize(page.width, page.height, 'pt'),
      formatSize(page.width, page.height, 'mm'),
      formatSize(page.width, page.height, 'in'),
      paperLabel(page.width, page.height),
      ORIENTATION_LABEL[orientationOf(page.width, page.height)],
      s.degrees(page.rotation),
    ]),
    numeric: [0],
  });
  const unit = options.boxUnit;
  sections.push({
    kind: 'table',
    title: s.boxTable(unit),
    columns: [s.page, s.media, s.crop, s.bleed, s.trim, s.art],
    rows: shown.map((page) => [
      String(page.number),
      boxCell(page.media, unit),
      page.cropSet ? boxCell(page.crop, unit) : s.notSet,
      boxCell(page.bleed, unit),
      boxCell(page.trim, unit),
      boxCell(page.art, unit),
    ]),
    numeric: [0],
  });
  if (pages.length > shown.length) {
    sections.push({ kind: 'note', tone: 'info', text: s.tableCut(shown.length, pages.length) });
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.displayNote });
  const summary =
    counts.size === 1 && common
      ? s.oneSize(pages.length, describe(common.page))
      : s.mixedSizes(pages.length, counts.size);
  return { summary: { tone: 'ok', text: summary }, sections };
}
