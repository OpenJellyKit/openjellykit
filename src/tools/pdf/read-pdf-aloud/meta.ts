import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'read-pdf-aloud',
  category: 'pdf',
  title: 'Read PDF Aloud with On-Device Voices',
  description:
    'Listen to a PDF read aloud by the voices built into your device, with the sentence being spoken highlighted and controls for speed, voice and page.',
  intro:
    'Open a PDF and listen to it while you follow along: the text is split into sentences, the one being spoken is highlighted, and you can pause, skip a sentence, jump to a page, or change the voice and the speed at any point.\n\nOnly the speech voices your device has on board are offered. Some browsers also list online voices that would send every sentence to a speech service; those are left out, so the PDF never leaves this device. The browser’s speech cannot be recorded, so there is no audio file to download, and a scanned PDF has no text to read until it has been through OCR.',
  keywords: [
    'pdf to speech',
    'pdf text to speech',
    'pdf to audio',
    'listen to pdf',
    'pdf reader voice',
    'speak pdf',
    'pdf narrator',
    'dyslexia reading aid',
  ],
  related: [
    'pdf/pdf-to-text',
    'pdf/pdf-to-epub',
    'pdf/ocr-pdf',
    'pdf/pdf-word-counter',
    'pdf/pdf-to-html',
  ],
  flags: { heavy: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, takes the text out of the PDF one page at a time, so a long book can be read from the start while later pages are still coming.',
    'Lines are joined into paragraphs and split into sentences. Abbreviations such as Dr. and e.g., initials, decimals and quotes are kept within their sentence, and a very long sentence is cut at a comma or a space so the speech engine does not stop partway.',
    'Each sentence is spoken by your browser’s speech engine with an on-device voice. Voice and speed changes apply from the next sentence. If the engine drops a sentence or does not confirm a pause, the tool works around it and says so.',
    'Nothing is sent anywhere: the PDF, its text and the speech all stay in this browser.',
  ],
  faq: [
    {
      q: 'Why can I not choose some of my voices?',
      a: 'Only voices the browser marks as running on your device are offered. Online voices send the text to a speech service to be spoken, which would mean your PDF leaves the device. If the browser has no on-device voice at all, the page says so and still shows the text.',
    },
    {
      q: 'Can I save the reading as an audio file?',
      a: 'No. Browsers do not let a page record their built-in speech, so there is no download. The page reads the PDF to you live, as often as you like.',
    },
    {
      q: 'Why did the reading stop when I switched apps?',
      a: 'Phones usually stop speech when the page goes into the background. When you come back the tool says where it stopped; press Play to carry on from that sentence.',
    },
    {
      q: 'Which languages does it read?',
      a: 'Any language your device has a voice for. The tool starts with a voice for the PDF’s declared language or, failing that, your browser’s, and says when none matches. Sentences are found from punctuation, including Chinese and Japanese full stops; text with no sentence marks, such as Thai, is cut by length instead.',
    },
    {
      q: 'Does it work on scanned PDFs or very long books?',
      a: 'A scanned page has no text, and the tool says so for each one; the OCR tool on this site can add a text layer. Books of up to 5,000 pages and 300 MB open, and only the page in view is drawn, so a long book does not slow the page down.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Read aloud',
    intent: 'inspect',
    relevance: 35,
    demoteWhen: ['encrypted', 'scanned'],
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
