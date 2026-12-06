import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-recompress', {
  encrypted: 'This PDF is encrypted.',
  encryptedDetail:
    'Its contents cannot be rewritten while it is protected. Remove the password or the restrictions first, then try again.',
  unreadable: 'That file could not be read as a PDF.',
  unreadableDetail: 'It may be damaged, or not a PDF at all.',
  noPages: 'This PDF has no pages.',
  noPageImages: 'There are no page images to build a PDF from.',
});
