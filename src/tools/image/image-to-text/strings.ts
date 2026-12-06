import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-to-text', {
  joinLinesIntoParagraphs: 'Join lines into paragraphs',
  removesTheLineBreaks:
    'Removes the line breaks of the original layout and rejoins hyphenated words.',
  dropAnImageWithText: 'Drop an image with text',
  aScreenshotPhotoOr: 'A screenshot, photo or scan. PNG, JPG or WebP.',
  text: 'Text',
  chooseAnImageAnd: 'Choose an image and the text in it appears here.',
  loadingTextRecognitionEngine: 'Loading text recognition engine',
  highConfidence: 'High confidence',
  moderateConfidenceCheckNamesAnd: 'Moderate confidence: check names and numbers',
  lowConfidenceExpectMistakes: 'Low confidence: expect mistakes',
  noTextWasFound: 'No text was found in this image.',
  tryASharperImage: 'Try a sharper image with larger, upright text, cropped close to the words.',
  recognised: (words: number, value: string, label: string, confidence: number) =>
    `${words} ${value} recognised. ${label} (${confidence}%).`,
  word: 'word',
  words: 'words',
  recognisedText: 'Recognised text',
  preparingImage: 'Preparing image',
  couldNotRecognise: 'This image could not be read for text recognition.',
  tryASmallerImage: 'Try a smaller image, or crop it closer to the text.',
});
