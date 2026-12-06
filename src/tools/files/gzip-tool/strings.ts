import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/gzip-tool', {
  direction: 'Direction',
  auto: 'Automatic',
  compress: 'Compress',
  decompress: 'Decompress',
  directionHelp: 'Automatic decompresses gzip files and compresses everything else.',
  format: 'Format',
  gzip: 'gzip (.gz)',
  zlib: 'zlib (.zz)',
  deflate: 'Raw deflate',
  level: 'Compression',
  fastest: 'Fastest',
  balanced: 'Balanced',
  smallest: 'Smallest',
  keepName: 'Store file name and date',
  keepNameHelp: 'Written into the gzip header, as the gzip command does.',
  action: 'Run',
  dropTitle: 'Drop files to compress or decompress',
  reading: 'Reading',
  compressing: 'Compressing',
  decompressing: 'Decompressing',
  gzipData: 'gzip data',
  zlibData: 'zlib data',
  plainData: 'Not compressed',
  incomplete: (name: string) =>
    `${name} ends too early: the compressed data is incomplete. Download it again if you can.`,
  damaged: (name: string) =>
    `${name} could not be decompressed: it is not gzip, zlib or deflate data, or it is damaged.`,
  checksumFailed: (name: string) =>
    `${name} decompressed, but its checksum does not match, so the result would be corrupt. The file is damaged.`,
  tooLarge: (name: string) =>
    `${name} expands to more than 1 GB, which is more than this tool can hold in memory.`,
});
