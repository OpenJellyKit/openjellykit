import { metadataKinds, stripMetadata, type BlockKind } from '@/engines/image-metadata';
import type { Options } from './options';
import { s } from './strings';

const KIND_LABELS: Partial<Record<BlockKind, string>> = {
  exif: s.kindExif,
  xmp: s.kindXmp,
  iptc: s.kindIptc,
  comment: s.kindComment,
  text: s.kindText,
  time: s.kindTime,
  thumbnail: s.kindThumbnail,
  trailer: s.kindTrailer,
  other: s.kindOther,
};

/** A short note for the file list: which kinds of metadata the file holds. */
export function describeMetadata(bytes: Uint8Array): string {
  const labels = metadataKinds(bytes)
    .map((kind) => KIND_LABELS[kind])
    .filter((label): label is string => Boolean(label));
  return labels.length ? s.found(labels.join(s.listJoin)) : s.clean;
}

/** The file without its metadata, in the same format, with the picture data untouched. */
export function cleanImage(bytes: Uint8Array, options: Options): Uint8Array<ArrayBuffer> {
  return stripMetadata(bytes, {
    keepOrientation: options.keepOrientation,
    keepColorProfile: options.keepColorProfile,
  }).bytes;
}
