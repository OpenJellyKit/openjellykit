import { describe, expect, it } from 'vitest';
import { acceptList, kindById } from './file-kinds';
import {
  decodeFileRoutes,
  encodeFileRoutes,
  kindOfFile,
  routesFor,
  type RouteTool,
} from './file-routes';

const tool = (
  href: string,
  accepts: string[],
  produces: string[],
  relevance = 50,
  title = href,
): RouteTool => ({ href, title, action: 'Do it', relevance, accepts, produces });

const TOOLS: RouteTool[] = [
  tool('/pdf/merge-pdf/', ['application/pdf'], ['application/pdf'], 92, 'Merge PDF'),
  tool('/image/image-compressor/', ['image/*'], ['image/webp', 'image/jpeg'], 92),
  tool('/pdf/images-to-pdf/', ['image:raster'], ['application/pdf'], 80, 'Images to PDF'),
  tool(
    '/pdf/docx-to-pdf/',
    ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['application/pdf'],
    60,
  ),
  tool('/files/zip-extractor/', ['application/zip'], ['*'], 90),
  tool('/files/hex-viewer/', ['*'], [], 10),
  tool('/image/circle-crop/', ['image:raster'], ['image/png'], 40),
];
const merge = { href: '/pdf/merge-pdf/', accept: acceptList(['application/pdf']) };

describe('kindOfFile', () => {
  it('goes by the name first, then the declared type', () => {
    expect(kindOfFile({ name: 'holiday.JPG', type: '' })?.id).toBe('image/jpeg');
    expect(kindOfFile({ name: 'holiday', type: 'image/jpeg' })?.id).toBe('image/jpeg');
    expect(kindOfFile({ name: 'scan.heif', type: 'image/heif' })?.id).toBe('image/heic');
    expect(kindOfFile({ name: 'a', type: 'image/x-png' })?.id).toBe('image/png');
  });

  it('knows nothing about a file with no extension and no useful type', () => {
    expect(kindOfFile({ name: 'README', type: '' })).toBeNull();
    expect(kindOfFile({ name: 'blob', type: 'application/octet-stream' })).toBeNull();
    expect(kindOfFile({ name: 'x.qqqzz', type: 'made/up' })).toBeNull();
  });
});

describe('routesFor', () => {
  const jpeg = kindById('image/jpeg')!;

  it('offers what turns the file into something the refusing tool takes, and only that', () => {
    expect(routesFor(jpeg, TOOLS, merge).map((route) => route.href)).toEqual([
      '/pdf/images-to-pdf/',
    ]);
    const docx = kindOfFile({ name: 'letter.docx', type: '' })!;
    expect(routesFor(docx, TOOLS, merge).map((route) => route.href)).toEqual(['/pdf/docx-to-pdf/']);
    // An archive may hold PDFs: extracting it feeds Merge PDF.
    const zip = kindById('application/zip')!;
    expect(routesFor(zip, TOOLS, merge).map((route) => route.href)).toEqual([
      '/files/zip-extractor/',
    ]);
  });

  it('falls back to the most relevant tools that take the file at all', () => {
    const textTool = { href: '/text/word-counter/', accept: acceptList(['text/plain']) };
    expect(routesFor(jpeg, TOOLS, textTool).map((route) => route.href)).toEqual([
      '/image/image-compressor/',
      '/pdf/images-to-pdf/',
    ]);
  });

  it('never offers the refusing tool itself, and honours the cap', () => {
    const pdf = kindById('application/pdf')!;
    expect(routesFor(pdf, TOOLS, merge).map((route) => route.href)).not.toContain(
      '/pdf/merge-pdf/',
    );
    expect(routesFor(jpeg, TOOLS, { href: '/x/', accept: [] }, 1)).toHaveLength(1);
  });

  it('round-trips through the compact file', () => {
    expect(decodeFileRoutes(encodeFileRoutes(TOOLS))).toEqual(TOOLS);
    expect(decodeFileRoutes({ v: 2, tools: [] } as never)).toEqual([]);
  });
});
