import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-compose', {
  cannotWrite: (characters: string) =>
    `The PDF cannot contain these characters with the fonts available: ${characters}`,
  cannotWriteDetail:
    'The built-in font covers Latin, Greek and Cyrillic. For other characters, add a TTF or OTF font that has them, or remove them from the text.',
  cannotWriteWithFont:
    'Neither the built-in font nor the font you added has these characters. Add a font that does, or remove them from the text.',
  complexScript: (names: string) =>
    `This text includes ${names}, which this tool cannot lay out correctly.`,
  complexScriptDetail:
    'Right-to-left scripts and scripts whose letters join or reorder need text shaping that this tool does not do, so it stops rather than make a PDF that reads wrongly.',
  tooManyCharacters: (limit: string) =>
    `This document is too long to lay out here: the limit is ${limit} characters.`,
  tooManyImages: (limit: number) => `This document has more than ${limit} images.`,
  tooManyPages: (limit: number) => `The PDF would have more than ${limit} pages.`,
  tooManyPagesDetail: 'Split the document into parts, or choose a smaller font size or margins.',
  imageTooLarge: (megapixels: number) =>
    `An image is too large to add (more than ${megapixels} megapixels). Make it smaller first.`,
  badImage: 'An image could not be added because its data is damaged.',
  tooDeep: 'The document is nested too deeply (lists or quotes inside each other) to lay out.',
  badPage: 'The page size must be a positive number of points on each side.',
  badText: 'Choose a font size from 1 to 200 points and a line height from 0.8 to 4.',
  marginsTooLarge: 'The margins leave too little room on the page for text. Make them smaller.',
  fontUnavailable:
    'The font could not be loaded. Check the connection and try again; once it has loaded, it also works offline.',
  badFont: 'That font file could not be read. Choose a TTF or OTF font.',
  fontCollection:
    'That file is a font collection (TTC). Choose a single TTF or OTF font from the collection instead.',
  webFont: 'WOFF and WOFF2 web fonts cannot be embedded here. Choose a TTF or OTF font.',
  scriptHebrew: 'Hebrew',
  scriptArabic: 'Arabic',
  scriptSyriac: 'Syriac',
  scriptThaana: 'Thaana',
  scriptNKo: 'N’Ko',
  scriptDevanagari: 'Devanagari',
  scriptBengali: 'Bengali',
  scriptGurmukhi: 'Gurmukhi',
  scriptGujarati: 'Gujarati',
  scriptOriya: 'Oriya',
  scriptTamil: 'Tamil',
  scriptTelugu: 'Telugu',
  scriptKannada: 'Kannada',
  scriptMalayalam: 'Malayalam',
  scriptSinhala: 'Sinhala',
  scriptThai: 'Thai',
  scriptLao: 'Lao',
  scriptTibetan: 'Tibetan',
  scriptMyanmar: 'Myanmar',
  scriptKhmer: 'Khmer',
  scriptMongolian: 'Mongolian',
  scriptJavanese: 'Javanese',
  scriptBalinese: 'Balinese',
});
