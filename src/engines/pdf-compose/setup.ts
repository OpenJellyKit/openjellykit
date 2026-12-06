/**
 * Page setup from the choices a tool offers: a paper size by id, an
 * orientation and margins in millimetres.
 */
import { MM_PER_INCH, PAPER_SIZES, POINTS_PER_INCH } from '@/engines/paper-size';
import type { PageSetup } from './model';

export const mmToPoints = (mm: number): number => (mm / MM_PER_INCH) * POINTS_PER_INCH;

/** Width and height in points of a paper size from `@/engines/paper-size`, by id. A4 if unknown. */
export function paperPoints(
  id: string,
  orientation: 'portrait' | 'landscape',
): { width: number; height: number } {
  const paper =
    PAPER_SIZES.find((size) => size.id === id) ?? PAPER_SIZES.find((size) => size.id === 'a4');
  const short = mmToPoints(paper?.shortMm ?? 210);
  const long = mmToPoints(paper?.longMm ?? 297);
  return orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}

export type PageOptions = Omit<PageSetup, 'width' | 'height' | 'margins'> & {
  paper: string;
  orientation: 'portrait' | 'landscape';
  /** The same margin on all four sides, in millimetres. */
  marginMm: number;
};

export function pageSetup(options: PageOptions): PageSetup {
  const { paper, orientation, marginMm, ...rest } = options;
  const margin = mmToPoints(marginMm);
  return {
    ...paperPoints(paper, orientation),
    margins: { top: margin, right: margin, bottom: margin, left: margin },
    ...rest,
  };
}
