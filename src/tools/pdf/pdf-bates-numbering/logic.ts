import { openPdf, pdfFileName, savePdf, type PDFDocument } from '@/engines/pdf-pages';
import {
  mmToPt,
  parseHexColor,
  stampPages,
  type Stamp,
  type TextRasterizer,
} from '@/engines/pdf-stamp';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** "CASE-" + 101 padded to 6 digits + "" -> "CASE-000101". */
export function batesLabel(options: Pick<Options, 'prefix' | 'digits' | 'suffix'>, value: number) {
  return `${options.prefix}${String(value).padStart(options.digits, '0')}${options.suffix}`;
}

export type FilePlan = { first: number; last: number; stamps: Stamp[] };

/**
 * Numbers every page of every file in order, carrying on from one file to the
 * next. Refuses a count that would outgrow the digits, because Bates numbers
 * are expected to keep one width throughout a production.
 */
export function planBates(pageCounts: readonly number[], options: Options): FilePlan[] {
  const { start, digits } = options;
  if (!(Number.isInteger(start) && start >= 0 && start <= 999_999_999)) {
    throw new ToolError(s.badStart);
  }
  if (!(Number.isInteger(digits) && digits >= 1 && digits <= 12)) throw new ToolError(s.badDigits);
  const total = pageCounts.reduce((sum, count) => sum + count, 0);
  const last = start + total - 1;
  if (total > 0 && String(last).length > digits) {
    throw new ToolError(s.overflow(last, digits), { detail: s.overflowDetail });
  }

  const color = parseHexColor(options.color);
  const margin = mmToPt(options.margin);
  let next = start;
  return pageCounts.map((count) => {
    const first = next;
    const stamps = Array.from({ length: count }, (_, index) => ({
      index,
      text: batesLabel(options, first + index),
      position: options.position,
      margin,
      size: options.size,
      font: options.font,
      color,
    }));
    next += count;
    return { first, last: next - 1, stamps };
  });
}

/** A file name with the Bates range in it; characters file systems refuse become "_". */
export function outputName(original: string, options: Options, plan: FilePlan): string {
  const range = `${batesLabel(options, plan.first)}-${batesLabel(options, plan.last)}`;
  return pdfFileName(original, range.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_'));
}

export async function countPages(data: Uint8Array | ArrayBuffer, name?: string): Promise<number> {
  return (await openPdf(data, { name })).getPageCount();
}

export type Input = { name: string; data: Uint8Array | ArrayBuffer };

/** Stamps Bates numbers across several PDFs in order and returns one numbered PDF for each. */
export async function batesNumber(
  inputs: readonly Input[],
  options: Options,
  hooks: {
    rasterize?: TextRasterizer;
    signal?: AbortSignal;
    onStep?: (step: 'reading' | 'stamping', name: string) => void;
  } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer> }[]> {
  const documents: PDFDocument[] = [];
  for (const input of inputs) {
    hooks.signal?.throwIfAborted();
    hooks.onStep?.('reading', input.name);
    documents.push(await openPdf(input.data, { name: input.name }));
  }
  const plans = planBates(
    documents.map((document) => document.getPageCount()),
    options,
  );

  const outputs = [];
  for (const [at, document] of documents.entries()) {
    const input = inputs[at];
    const plan = plans[at];
    if (!input || !plan) continue;
    hooks.signal?.throwIfAborted();
    hooks.onStep?.('stamping', input.name);
    await stampPages(document, plan.stamps, { rasterize: hooks.rasterize, signal: hooks.signal });
    outputs.push({ name: outputName(input.name, options, plan), data: await savePdf(document) });
  }
  return outputs;
}
