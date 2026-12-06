import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** What fills one page: a JPEG as the browser encoded it, or 8-bit gray pixels. */
export type PageImage =
  | { kind: 'jpeg'; bytes: Uint8Array }
  | { kind: 'gray'; width: number; height: number; pixels: Uint8Array };

export type RasterPdfWriter = {
  /** Adds a page `width` × `height` points, filled edge to edge by `image`. */
  addPage(width: number, height: number, image: PageImage): Promise<void>;
  readonly pageCount: number;
  save(): Promise<Uint8Array<ArrayBuffer>>;
};

/**
 * A new PDF built one page image at a time, so a long document never holds
 * more than one page's pixels at once. JPEGs are stored as they are
 * (DCTDecode, nothing decoded); gray pixels as a Flate-compressed DeviceGray
 * image, which prints with black ink only.
 */
export async function createRasterPdf(): Promise<RasterPdfWriter> {
  const lib = await import('pdf-lib');
  const document = await lib.PDFDocument.create({ updateMetadata: false });
  let count = 0;
  return {
    get pageCount() {
      return count;
    },
    async addPage(width, height, image) {
      if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
        throw new ToolError(s.badPageSize, { detail: s.badPageSizeDetail });
      }
      const page = document.addPage([width, height]);
      if (image.kind === 'jpeg') {
        const embedded = await document.embedJpg(image.bytes);
        page.drawImage(embedded, { x: 0, y: 0, width, height });
      } else {
        const valid =
          Number.isInteger(image.width) &&
          Number.isInteger(image.height) &&
          image.width > 0 &&
          image.height > 0 &&
          image.pixels.length === image.width * image.height;
        if (!valid) throw new ToolError(s.pixelsMismatch);
        const stream = document.context.flateStream(image.pixels, {
          Type: code`XObject`,
          Subtype: code`Image`,
          Width: image.width,
          Height: image.height,
          ColorSpace: code`DeviceGray`,
          BitsPerComponent: 8,
        });
        const name = page.node.newXObject(code`Im`, document.context.register(stream));
        page.pushOperators(
          lib.pushGraphicsState(),
          lib.concatTransformationMatrix(width, 0, 0, height, 0, 0),
          lib.drawObject(name),
          lib.popGraphicsState(),
        );
      }
      count += 1;
    },
    async save() {
      if (count === 0) throw new ToolError(s.noPages);
      return (await document.save()) as Uint8Array<ArrayBuffer>;
    },
  };
}
