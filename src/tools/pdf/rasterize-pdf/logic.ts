import { checkDpi, type RasterEncoding } from '@/engines/pdf-page-raster';
import { pdfFileName } from '@/engines/pdf-pages';
import type { Options } from './options';

export type RasterPlan = { dpi: number; encoding: RasterEncoding };

/** The options as the engine takes them: a resolution and a JPEG quality. */
export function planFor(options: Options): RasterPlan {
  const dpi = Number(options.dpi);
  checkDpi(dpi);
  const quality = Math.min(100, Math.max(1, Math.round(options.quality)));
  return { dpi, encoding: { kind: 'jpeg', quality } };
}

/** "Contract.pdf" -> "Contract-flattened.pdf". */
export function outputName(name: string): string {
  return pdfFileName(name, 'flattened');
}
