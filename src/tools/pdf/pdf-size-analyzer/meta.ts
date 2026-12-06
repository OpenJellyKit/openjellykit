import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-size-analyzer',
  category: 'pdf',
  title: 'PDF Size Analyzer',
  description:
    'See why a PDF is so large: how many bytes go to images, fonts, page content, attachments and structure.',
  intro:
    'A twelve-page report that weighs 40 MB has a reason, and it is rarely the text. Drop a PDF here to see its size broken down by kind: images, embedded fonts, the drawing instructions of each page, drawings reused across pages, attached files, metadata and the file’s own structure.\n\nThe largest objects are listed one by one, with an image’s pixel size and encoding, a font’s name and the pages that use each, so you know exactly what to shrink, replace or remove before you send the file.',
  keywords: [
    'why is my pdf so big',
    'file size breakdown',
    'large pdf',
    'reduce size',
    'heavy pdf',
    'embedded fonts',
    'image size',
    'bloated',
    'what takes space',
  ],
  related: [
    'pdf/extract-pdf-images',
    'pdf/pdf-font-inspector',
    'pdf/pdf-structure-inspector',
    'pdf/pdf-attachment-extractor',
    'pdf/remove-pdf-metadata',
    'pdf/pdf-to-jpg',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is opened in your browser, in the background so the page stays responsive; nothing is uploaded.',
    'Every stored object that holds data is measured at the size it takes in the file, compressed or not, and sorted by what it is: an image, a font program, the drawing instructions of a page, a reused drawing, an attached file, or metadata.',
    'Whatever is left over (page and font descriptions, the index that locates each object, space from earlier edits) is shown as structure, so the parts always add up to the whole file.',
  ],
  faq: [
    {
      q: 'Are the numbers exact?',
      a: 'Yes for images, fonts, page content, attachments and metadata: each is the number of bytes that object occupies in the file. Structure is the remainder, so everything adds up to the file size.',
    },
    {
      q: 'Does it make the file smaller?',
      a: 'No. It only reports. Use what it shows to decide what to do: lower the resolution of large images, remove attachments, or use fonts that are embedded only for the characters used.',
    },
    {
      q: 'What is a reused drawing?',
      a: 'A piece of content stored once and drawn wherever it is needed, such as a logo in every page header or a vector chart. The pages column shows where each one appears.',
    },
    {
      q: 'Can it analyse a password-protected PDF?',
      a: 'No. An encrypted file is refused with a message saying so. Remove the password first.',
    },
    {
      q: 'How large a file can it read?',
      a: 'Up to 500 MB. Big files take a few seconds, and you can cancel at any time.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'See what takes space',
    intent: 'inspect',
    relevance: 30,
    boostWhen: ['large'],
    demoteWhen: ['encrypted'],
  },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
