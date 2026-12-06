import { bytesToBase64 } from '@/engines/base64';
import { FORMAT_LABEL, sniffImageType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Past this, the readout adds a note that a separate file is usually the better choice. */
export const LARGE_BYTES = 10 * 1024;

export type Encoded = {
  mime: string;
  formatLabel: string;
  base64: string;
  dataUri: string;
  width?: number;
  height?: number;
  animated: boolean;
};

/** Escapes text for a double-quoted HTML attribute. */
export function escapeAttribute(text: string): string {
  return text
    .replace(/&/g, code`&amp;`)
    .replace(/"/g, code`&quot;`)
    .replace(/</g, code`&lt;`)
    .replace(/>/g, code`&gt;`);
}

/**
 * Encodes an image file. The MIME type in the data URI comes from the file's bytes, not its name,
 * so a PNG saved as "photo.jpg" is still labelled image/png and displays everywhere.
 */
export function encodeImage(bytes: Uint8Array): Encoded {
  if (bytes.length === 0) throw new ToolError(s.empty);
  const sniffed = sniffImageType(bytes);
  if (!sniffed) throw new ToolError(s.notAnImage, { detail: s.notAnImageDetail });
  const base64 = bytesToBase64(bytes);
  return {
    mime: sniffed.mime,
    formatLabel: FORMAT_LABEL[sniffed.format],
    base64,
    dataUri: code`data:${sniffed.mime};base64,${base64}`,
    width: sniffed.width,
    height: sniffed.height,
    animated: sniffed.animated,
  };
}

export function htmlTag(dataUri: string, alt: string): string {
  return code`<img src="${dataUri}" alt="${escapeAttribute(alt.trim())}">`;
}

export function cssRule(dataUri: string): string {
  return code`background-image: url("${dataUri}");`;
}

/** Percentage by which the data URI is longer than the file, to one decimal place. */
export function growthPercent(fileBytes: number, uriLength: number): number {
  return fileBytes === 0 ? 0 : Math.round(((uriLength - fileBytes) / fileBytes) * 1000) / 10;
}

export function buildReadout(bytes: Uint8Array, options: Options): Readout {
  const encoded = encodeImage(bytes);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.encodedSize, value: formatBytes(encoded.dataUri.length) },
        { label: s.original, value: formatBytes(bytes.length) },
        {
          label: s.growth,
          value: s.growthValue(
            formatNumber(growthPercent(bytes.length, encoded.dataUri.length), 1),
          ),
        },
      ],
    },
    {
      kind: 'rows',
      rows: [
        { label: s.format, value: encoded.mime, mono: true },
        ...(encoded.width && encoded.height
          ? [{ label: s.dimensions, value: s.pixels(encoded.width, encoded.height) }]
          : []),
      ],
    },
  ];
  if (bytes.length > LARGE_BYTES) sections.push({ kind: 'note', tone: 'warn', text: s.largeNote });
  if (encoded.animated) sections.push({ kind: 'note', tone: 'info', text: s.animatedNote });
  sections.push(
    { kind: 'code', title: s.dataUri, text: encoded.dataUri, wrap: true },
    { kind: 'code', title: s.html, text: htmlTag(encoded.dataUri, options.alt), wrap: true },
    { kind: 'code', title: s.css, text: cssRule(encoded.dataUri), wrap: true },
    { kind: 'code', title: s.raw, text: encoded.base64, wrap: true },
  );
  return {
    summary: {
      tone: 'ok',
      text: s.encoded(encoded.formatLabel, formatBytes(encoded.dataUri.length)),
    },
    sections,
  };
}
