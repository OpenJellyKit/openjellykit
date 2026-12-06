import { htmlToMarkdown } from '@/engines/html-markdown';
import { cleanHtmlSource, htmlDocument } from '@/engines/markdown';
import { isAbortError, ToolError } from '@/lib/errors';
import { baseName, type OutputFile } from '@/lib/files';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const loadMammoth = lazyLib(() => import('mammoth/mammoth.browser'));

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/x-emf': 'emf',
  'image/emf': 'emf',
  'image/x-wmf': 'wmf',
  'image/wmf': 'wmf',
};

// Word's own style names that have a plain HTML meaning mammoth does not map by itself.
const STYLE_MAP = [
  code`p[style-name='Title'] => h1:fresh`,
  code`p[style-name='Quote'] => blockquote > p:fresh`,
  code`p[style-name='Intense Quote'] => blockquote > p:fresh`,
];

/** The file extension for an image's MIME type: "image/jpeg" -> "jpg". */
export function imageExtension(contentType: string): string {
  return EXTENSIONS[contentType.toLowerCase()] ?? 'bin';
}

/** Says why bytes are not a .docx before the converter is loaded. */
export function checkDocx(bytes: Uint8Array): void {
  const [a, b, c, d] = bytes;
  if (a === 0xd0 && b === 0xcf && c === 0x11 && d === 0xe0) throw new ToolError(s.legacyDoc);
  if (a !== 0x50 || b !== 0x4b || c !== 0x03 || d !== 0x04) throw new ToolError(s.notDocx);
}

/** The folder the pictures go in, named after the document: "Report.docx" -> "Report-images". */
export function imageFolder(fileName: string): string {
  const base = baseName(fileName).trim() || s.untitled;
  return code`${base}-images`;
}

type Image = { name: string; blob: Blob };

function withoutEmptyImages(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of Array.from(doc.body.querySelectorAll('img'))) {
    if (!img.getAttribute('src')) img.remove();
  }
  return doc.body.innerHTML;
}

/**
 * A .docx as a Markdown or HTML file, plus one file per picture when they are
 * kept. Picture paths are relative, so the files work together once unzipped.
 */
export async function convertDocx(
  bytes: Uint8Array<ArrayBuffer>,
  fileName: string,
  options: Options,
  signal?: AbortSignal,
  progress?: (fraction: number | null, label: string) => void,
): Promise<OutputFile[]> {
  checkDocx(bytes);
  progress?.(null, s.loading);
  const mammoth = await loadMammoth();
  signal?.throwIfAborted();
  progress?.(null, s.converting);

  const folder = imageFolder(fileName);
  const images: Image[] = [];
  const convertImage = mammoth.images.imgElement(async (image) => {
    if (options.images === 'omit') return { src: '' };
    const data = await image.readAsArrayBuffer();
    const name = code`image-${images.length + 1}.${imageExtension(image.contentType)}`;
    images.push({
      name: code`${folder}/${name}`,
      blob: new Blob([data], { type: image.contentType }),
    });
    return { src: code`${encodeURIComponent(folder)}/${name}` };
  });

  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) },
      { convertImage, styleMap: STYLE_MAP, externalFileAccess: false },
    );
    html = result.value;
  } catch (error) {
    if (isAbortError(error) || error instanceof ToolError) throw error;
    throw new ToolError(s.unreadable);
  }
  signal?.throwIfAborted();
  if (options.images === 'omit') html = withoutEmptyImages(html);

  const base = baseName(fileName).trim() || s.untitled;
  let document: OutputFile;
  if (options.format === 'html') {
    const body = await cleanHtmlSource(html);
    if (!body.trim()) throw new ToolError(s.empty);
    const heading = new DOMParser().parseFromString(body, 'text/html').querySelector('h1');
    const title = heading?.textContent?.replace(/\s+/g, ' ').trim() || base;
    document = {
      name: code`${base}.html`,
      blob: new Blob([htmlDocument(body, title)], { type: 'text/html' }),
    };
  } else {
    const { markdown } = await htmlToMarkdown(
      html,
      {
        headingStyle: options.headingStyle,
        bullet: '-',
        codeBlock: 'fenced',
        gfm: options.gfm,
        images: 'keep',
        tidy: false,
      },
      signal,
    );
    if (!markdown.trim()) throw new ToolError(s.empty);
    document = {
      name: code`${base}.md`,
      blob: new Blob([code`${markdown}\n`], { type: 'text/markdown' }),
    };
  }
  return [document, ...images];
}
