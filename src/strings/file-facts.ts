import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The short facts read from a file before any tool opens it (src/lib/file-facts.ts). */
export const s = defineStrings('lib/file-facts', {
  pages: (count: number, approximate: boolean) =>
    approximate
      ? `about ${pluralize(count, 'page')}`
      : `${formatNumber(count, 0)} ${count === 1 ? 'page' : 'pages'}`,
  pdfVersion: (version: string) => `PDF ${version}`,
  dimensions: (width: number, height: number) => `${width} × ${height}`,
  animated: 'animated',
  frames: (count: number) => `${formatNumber(count, 0)} frames`,
  rows: (count: number, approximate: boolean) =>
    approximate
      ? `about ${formatNumber(count, 0)} rows`
      : `${formatNumber(count, 0)} ${count === 1 ? 'row' : 'rows'}`,
  columns: (count: number) => `${formatNumber(count, 0)} ${count === 1 ? 'column' : 'columns'}`,
  lines: (count: number, approximate: boolean) =>
    approximate
      ? `about ${formatNumber(count, 0)} lines`
      : `${formatNumber(count, 0)} ${count === 1 ? 'line' : 'lines'}`,
  words: (count: number) => `${formatNumber(count, 0)} ${count === 1 ? 'word' : 'words'}`,
  jsonItems: (count: number) => `${formatNumber(count, 0)} ${count === 1 ? 'item' : 'items'}`,
  jsonKeys: (count: number) => `${formatNumber(count, 0)} ${count === 1 ? 'key' : 'keys'}`,
  features: (count: number) => `${formatNumber(count, 0)} ${count === 1 ? 'feature' : 'features'}`,
  filesInside: (count: number) =>
    `${formatNumber(count, 0)} ${count === 1 ? 'file' : 'files'} inside`,
  rootElement: (name: string) => `root <${name}>`,
  channels: (count: number) =>
    count === 1 ? 'mono' : count === 2 ? 'stereo' : `${count} channels`,
  utf16: 'UTF-16',
  windows1252: 'Windows-1252',
});
