/**
 * Image metadata engine: reads what a photo says about itself (place, device, time, owner) and
 * removes it without re-encoding the picture.
 *
 * Reading uses exifr, loaded on first use; WebP files, which exifr does not open, are read through
 * their EXIF chunk. Removing works on the file's own structure for JPEG, PNG and WebP, so the
 * compressed image data is copied unchanged.
 *
 * Used by security/exif-viewer and security/exif-remover, and meant for image/image-metadata-viewer
 * and image/strip-image-metadata.
 */
import { ToolError } from '@/lib/errors';
import {
  blocksOf,
  detectContainer,
  stripBlocks,
  type BlockKind,
  type ImageContainer,
  type StripOptions,
  type StripResult,
} from './containers';
import { s } from './strings';

export {
  detectContainer,
  type BlockKind,
  type ImageContainer,
  type StripOptions,
  type StripResult,
};
export { readMetadata, type PhotoMetadata, type Tag, type TagGroup } from './read';

/** The containers whose metadata this engine can remove without re-encoding. */
export const STRIPPABLE: readonly ImageContainer[] = ['jpeg', 'png', 'webp'];

/** The metadata block kinds present in a JPEG, PNG or WebP file, without reading their contents. */
export function metadataKinds(bytes: Uint8Array): BlockKind[] {
  const container = detectContainer(bytes);
  if (!container) throw new ToolError(s.unsupported);
  const blocks = blocksOf(bytes, container) ?? [];
  return [...new Set(blocks.map((b) => b.kind).filter((k) => k !== 'image' && k !== 'structure'))];
}

/**
 * Returns the file without its metadata. EXIF, XMP, IPTC, comments, text chunks, embedded
 * thumbnails, maker blocks and anything stored after the end of the image are removed. The
 * colour profile is kept unless asked otherwise, and the orientation can be carried over in a
 * new EXIF block that holds nothing else, so the photo still displays the right way up.
 */
export function stripMetadata(bytes: Uint8Array, options: StripOptions): StripResult {
  const container = detectContainer(bytes);
  if (!container) throw new ToolError(s.unsupported);
  if (!STRIPPABLE.includes(container)) throw new ToolError(s.cannotStrip);
  return stripBlocks(bytes, container, options);
}
