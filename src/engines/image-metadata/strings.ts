import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-metadata', {
  unsupported:
    'This file is not a JPEG, PNG, WebP, HEIC or TIFF image, so its metadata cannot be read.',
  cannotStrip:
    'Metadata can only be removed from JPEG, PNG and WebP files. Convert HEIC or TIFF photos to JPEG first.',
  damaged: 'The image file is damaged or cut short, so it cannot be processed safely.',
  unreadable: 'The metadata in this file could not be read. The file may be damaged.',
});
