import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-inspect', {
  notAPdf: 'This file is not a PDF.',
  noHeader:
    'A PDF starts with “%PDF-” and a version number near the very beginning. This file does not.',
  couldNotRead: 'This PDF is too damaged to read its structure.',
  tryRepair: 'Opening it in a PDF reader and saving a fresh copy may repair it.',
});
