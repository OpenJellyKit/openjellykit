import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pptx-slides', {
  notAPptx:
    'This file is not a PowerPoint presentation (.pptx). Open it in PowerPoint, Keynote, LibreOffice or Google Slides and save it as .pptx first.',
  oldOrProtected:
    'This file is an older PowerPoint file (.ppt) or a password-protected presentation. Save it as .pptx without a password, then try again.',
  damaged: 'This presentation is damaged: one of its parts could not be read.',
  damagedPart: (part: string) => `This presentation is damaged: ${part} could not be read.`,
  tooManyEntries: (limit: string) =>
    `This file holds more than ${limit} parts, far more than a real presentation has.`,
  unpacksTooLarge: (limit: string) =>
    `This presentation unpacks to more than ${limit}, too much to read in a browser tab. Compress its pictures in PowerPoint, or split it into smaller files.`,
  partTooLarge: (part: string) =>
    `Part of this presentation (${part}) is too large to read in a browser tab.`,
  noSlides: 'This presentation has no slides.',
  tooManySlides: (count: string, limit: string) =>
    `This presentation lists ${count} slides; at most ${limit} can be read.`,
  tooManySelected: (limit: string) =>
    `At most ${limit} slides can be converted at once. Choose a smaller range of slides.`,
  tooManyShapes: (slide: number, limit: string) =>
    `Slide ${slide} has more than ${limit} shapes, too many to draw.`,
  tooDeep: (slide: number) => `Slide ${slide} nests groups of shapes too deeply to draw.`,
  slideSize: 'The slide size in this presentation is not one PowerPoint could make.',
  xmlEntities:
    'This presentation contains XML declarations (DOCTYPE or ENTITY) that a real presentation never uses, so it was not read.',
  xmlTooDeep: (part: string) => `${part} is nested too deeply to read.`,
  tooManyPages: (limit: string) =>
    `The PDF would have more than ${limit} pages. Choose fewer slides, or leave out the speaker notes.`,
});
