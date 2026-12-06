import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-to-text',
  category: 'image',
  title: 'Image to Text (OCR)',
  description:
    'Extract the text from a photo, screenshot or scan using on-device text recognition, with its line breaks kept and nothing uploaded.',
  intro:
    'Pull the words out of a picture so you can copy, search or edit them. It works on screenshots, photographed documents, scanned pages and signs, and returns plain text with its line breaks intact.\n\nRecognition runs on your device using the Tesseract engine compiled to WebAssembly. Photos of letters, receipts and IDs are exactly the kind of thing that should not be uploaded, and here they are not.',
  keywords: [
    'ocr',
    'image to text',
    'extract text',
    'text recognition',
    'picture to text',
    'screenshot to text',
    'scan to text',
    'copy text from image',
    'photo to text',
    'read text',
  ],
  related: [
    'pdf/pdf-to-images',
    'image/image-compressor',
    'text/word-counter',
    'image/image-resizer',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The first time you use it, the recognition engine and its English language model (about 7 MB in total) are downloaded from this site and cached by your browser.',
    'Your browser decodes the image, turning a photo upright when the camera stored it on its side. A picture above about 16.8 megapixels, or longer than 16,384 pixels on one side, is scaled down to fit before it is read.',
    'The image is then analysed in a background worker: the engine finds lines of text, then recognises the characters with a neural network.',
    'The result is shown as plain text with a confidence score, ready to copy or download.',
  ],
  faq: [
    {
      q: 'Which languages does it read?',
      a: 'English, including digits and common punctuation. Text in other Latin-alphabet languages often comes out legibly but without their accented characters.',
    },
    {
      q: 'How can I get better results?',
      a: 'Use a sharp, well-lit image with the text upright and reasonably large, at least 20 pixels tall per line. Crop out everything that is not text, and avoid photographing at an angle.',
    },
    {
      q: 'Can it read handwriting?',
      a: 'Not reliably. The model is trained on printed text. Neat block capitals sometimes work; cursive rarely does.',
    },
    {
      q: 'What does the confidence score mean?',
      a: 'It is the engine’s own estimate of how sure it is, averaged over all words. Above 85% the text is usually accurate; below 60% expect to correct a good deal by hand.',
    },
  ],
  accepts: {
    kinds: ['image/*'],
    maxFiles: 1,
    action: 'Extract text (OCR)',
    intent: 'extract',
    relevance: 60,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxInputBytes: 50 * 1024 * 1024 },
});
