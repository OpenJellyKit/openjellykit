import { cleanText, complexScripts, fontkitMetrics, SANS_FILES } from '@/engines/pdf-compose';
import { ToolError } from '@/lib/errors';
import { labelText, layoutLabels, readLabels, withCopies } from './logic';
import type { Options } from './options';
import { s } from './strings';

type FontFiles = Parameters<typeof fontkitMetrics>[0];
type FontkitModule = { create(bytes: Uint8Array): unknown };

const MAX_LISTED = 12;

export type LabelPdf = { bytes: Uint8Array; sheets: number; labels: number; overflowed: number };

/**
 * The labels as a PDF, one page per sheet, with the text in Liberation Sans. pdf-lib blocks while
 * it works, so this runs in a worker. `loadFont` returns a font file's bytes by name.
 */
export async function labelPdf(
  text: string,
  options: Options,
  loadFont: (file: string) => Promise<Uint8Array>,
  onProgress?: (fraction: number) => void,
): Promise<LabelPdf> {
  const labels = withCopies(await readLabels(text, options), options).map((lines) =>
    lines.map((line) => cleanText(line).replace(/\s+/g, ' ').trim()),
  );
  const all = labelText(labels);
  const scripts = complexScripts(all);
  if (scripts.length > 0) throw new ToolError(s.pdfScripts(scripts.join(', ')));

  const [{ PDFDocument, rgb }, fontkitImport] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
  ]);
  const fontkit = fontkitImport.default as unknown as FontkitModule;
  const fontBytes = await loadFont(SANS_FILES.sans);
  const metrics = fontkitMetrics({ sans: fontkit.create(fontBytes) } as FontFiles);
  const missing = new Set<string>();
  for (const character of all) {
    if (/\s/u.test(character)) continue;
    if (metrics.faceFor(character, {}) === null) missing.add(character);
  }
  if (missing.size > 0) {
    throw new ToolError(s.pdfCharacters([...missing].slice(0, MAX_LISTED).join(' ')));
  }

  const layout = layoutLabels(labels, options, (value, size) =>
    metrics.widthOf(value, 'sans', size),
  );
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkitImport.default);
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const ink = rgb(0, 0, 0);
  const outline = rgb(0.6, 0.6, 0.6);
  const { pageWidth, pageHeight } = layout.geometry;
  for (const [index, sheet] of layout.pages.entries()) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    if (options.outlines) {
      for (const slot of sheet.slots) {
        page.drawRectangle({
          x: slot.x,
          y: pageHeight - slot.y - slot.height,
          width: slot.width,
          height: slot.height,
          borderColor: outline,
          borderWidth: 0.5,
        });
      }
    }
    for (const line of sheet.lines) {
      page.drawText(line.text, {
        x: line.x,
        y: pageHeight - line.y,
        size: line.size,
        font,
        color: ink,
      });
    }
    onProgress?.((index + 1) / layout.pages.length);
  }
  return {
    bytes: await pdf.save(),
    sheets: layout.pages.length,
    labels: layout.labels,
    overflowed: layout.overflowed,
  };
}
