import { formatBytes, formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/video-thumbnail-grid', {
  count: 'Pictures',
  countHelp: 'Taken at even steps through the whole video.',
  columns: 'Columns',
  size: 'Picture width',
  widthPx: (width: number) => `${width} px`,
  labels: 'Show the time under each picture',
  header: 'Show the file name, length and size at the top',
  theme: 'Background',
  light: 'Light',
  dark: 'Dark',
  format: 'Save as',
  action: 'Make contact sheet',
  dropTitle: 'Drop a video here',
  dropHint: 'MP4 and WebM open in every current browser; other formats depend on the browser.',
  opening: 'Opening the video',
  frameOf: (done: number, total: number) => `Picture ${done} of ${total}`,
  saving: 'Saving the image',
  details: (length: string, width: number, height: number, bytes: number) =>
    `Length ${length}  ·  ${formatNumber(width)} × ${formatNumber(height)}  ·  ${formatBytes(bytes)}`,
  describe: (length: string, width: number, height: number) =>
    `${length}, ${formatNumber(width)} × ${formatNumber(height)}`,
});
