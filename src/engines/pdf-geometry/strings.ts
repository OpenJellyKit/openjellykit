import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-geometry', {
  unreadable: 'This file could not be read as a PDF.',
  mayBeDamaged: 'It may be damaged, or not a PDF at all.',
  encryptedUnreadable: 'This PDF is encrypted in a way that hides its pages.',
  encryptedHelp: 'Its page list is stored inside encrypted data. Unlock it first, then try again.',
  noPages: 'This PDF has no pages.',
});
