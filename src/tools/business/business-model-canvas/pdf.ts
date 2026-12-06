import { cleanText, complexScripts, fontkitMetrics, SANS_FILES } from '@/engines/pdf-compose';
import { ToolError } from '@/lib/errors';
import { boardText, layoutBoard, PAGE, type Board } from './logic';
import type { TemplateId } from './options';
import { s } from './strings';

type FontFiles = Parameters<typeof fontkitMetrics>[0];
type FontkitModule = { create(bytes: Uint8Array): unknown };

const MAX_LISTED = 12;

/** The board with the text cleaned the way the PDF holds it: composed accents, no invisible controls. */
function cleanBoard(board: Board): Board {
  const notes: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (const [key, list] of Object.entries(board.notes))
    notes[key] = list.map((note) => cleanText(note));
  return { title: cleanText(board.title), notes };
}

/**
 * The board as a one-page A4 landscape PDF with real, selectable text in Liberation Sans.
 * `loadFont` returns a font file's bytes by name; in the browser that is `loadVendorFont`.
 */
export async function boardPdf(
  template: TemplateId,
  original: Board,
  loadFont: (file: string) => Promise<Uint8Array>,
): Promise<{ bytes: Uint8Array; overflowed: number }> {
  const board = cleanBoard(original);
  const text = boardText(template, board);
  const scripts = complexScripts(text);
  if (scripts.length > 0) throw new ToolError(s.pdfScripts(scripts.join(', ')));

  const [{ PDFDocument, rgb }, fontkitImport] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
  ]);
  const fontkit = fontkitImport.default as unknown as FontkitModule;
  const [regularBytes, boldBytes] = await Promise.all([
    loadFont(SANS_FILES.sans),
    loadFont(SANS_FILES['sans-bold']),
  ]);
  const metrics = fontkitMetrics({
    sans: fontkit.create(regularBytes),
    'sans-bold': fontkit.create(boldBytes),
  } as FontFiles);

  const missing = new Set<string>();
  for (const character of text) {
    if (/\s/u.test(character)) continue;
    if (metrics.faceFor(character, {}) === null) missing.add(character);
  }
  if (missing.size > 0) {
    throw new ToolError(s.pdfCharacters([...missing].slice(0, MAX_LISTED).join(' ')));
  }

  const layout = layoutBoard(template, board, (value, size, bold) =>
    metrics.widthOf(value, bold ? 'sans-bold' : 'sans', size),
  );

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkitImport.default);
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });
  const firstText = layout.items.find((item) => item.kind === 'text');
  if (firstText?.kind === 'text') pdf.setTitle(firstText.text, { showInWindowTitleBar: true });
  const page = pdf.addPage([PAGE.width, PAGE.height]);
  const ink = rgb(0.1, 0.1, 0.12);
  const rule = rgb(0.45, 0.45, 0.5);
  const flip = (y: number) => PAGE.height - y;
  for (const item of layout.items) {
    if (item.kind === 'rect') {
      page.drawRectangle({
        x: item.x,
        y: flip(item.y + item.height),
        width: item.width,
        height: item.height,
        borderColor: rule,
        borderWidth: 0.75,
      });
    } else if (item.kind === 'dot') {
      page.drawCircle({ x: item.x, y: flip(item.y), size: item.r, color: ink });
    } else {
      page.drawText(item.text, {
        x: item.x,
        y: flip(item.y),
        size: item.size,
        font: item.bold ? bold : regular,
        color: ink,
      });
    }
  }
  return { bytes: await pdf.save(), overflowed: layout.overflowed };
}
