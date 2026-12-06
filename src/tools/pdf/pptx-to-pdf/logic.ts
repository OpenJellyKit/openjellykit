import type { FontLoader } from '@/engines/pdf-compose';
import { parsePageRanges } from '@/engines/pdf-pages';
import {
  openPptx,
  presentationToPdf,
  type FeatureCounts,
  type ImageFormat,
  type SlideReport,
} from '@/engines/pptx-slides';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/**
 * The slides to convert, by position from 0. An empty choice means every
 * slide, hidden ones only when asked; slides named in the choice are
 * converted whether hidden or not.
 */
export function chooseSlides(
  spec: string,
  count: number,
  isHidden: (index: number) => boolean,
  includeHidden: boolean,
): number[] {
  const trimmed = spec.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'all') {
    const all = Array.from({ length: count }, (_, index) => index);
    const chosen = includeHidden ? all : all.filter((index) => !isHidden(index));
    if (chosen.length === 0) throw new ToolError(s.allHidden);
    return chosen;
  }
  try {
    return parsePageRanges(trimmed, count);
  } catch (cause) {
    if (cause instanceof ToolError) throw new ToolError(s.badRange(trimmed, count), { cause });
    throw cause;
  }
}

export type Conversion = {
  bytes: Uint8Array;
  pages: number;
  /** Slides in the presentation, and how many were converted. */
  slideCount: number;
  converted: number;
  slides: SlideReport[];
  deck: FeatureCounts;
  missing: string[];
  title: string | null;
};

export type ConvertDeps = {
  loadFont: FontLoader;
  convertImage?: (bytes: Uint8Array, format: ImageFormat) => Promise<Uint8Array | null>;
  signal?: AbortSignal;
  /** Fraction done, and the slide being drawn of how many. */
  onProgress?: (fraction: number, done: number, total: number) => void;
};

/** A .pptx to a PDF, with the report of what was not drawn. */
export async function convertPresentation(
  bytes: Uint8Array,
  options: Options,
  deps: ConvertDeps,
): Promise<Conversion> {
  const presentation = await openPptx(bytes);
  deps.signal?.throwIfAborted();
  const slides = chooseSlides(
    options.slides,
    presentation.slideCount,
    (index) => presentation.isHidden(index),
    options.hidden,
  );
  const result = await presentationToPdf(presentation, {
    slides,
    notes: options.notes,
    notesHeading: s.notesHeading,
    loadFont: deps.loadFont,
    convertImage: deps.convertImage,
    title: presentation.title ?? undefined,
    signal: deps.signal,
    onProgress: (fraction) =>
      deps.onProgress?.(fraction, Math.round(fraction * slides.length), slides.length),
  });
  return {
    bytes: result.bytes,
    pages: result.pages,
    slideCount: presentation.slideCount,
    converted: slides.length,
    slides: result.slides,
    deck: result.deck,
    missing: result.missing,
    title: presentation.title,
  };
}
