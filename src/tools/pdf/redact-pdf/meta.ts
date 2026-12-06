import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'redact-pdf',
  category: 'pdf',
  title: 'Redact PDF',
  description:
    'Black out names, numbers and whole passages in a PDF for good: redacted pages are rebuilt as pictures, so the text under a box is gone, not hidden.',
  intro:
    'A black rectangle drawn over text in a PDF hides nothing: the words are still in the file, and anyone can select them, search for them or copy them out. Real redaction removes what is underneath. Here you draw boxes over what must go, or search for a name, an email address or a number and have boxes placed over every match, then check them on the page.\n\nWhen you save, each page with a box is drawn again from scratch, the boxes are painted into its pixels, and that picture replaces the page. Nothing of the original page is carried into the new file. Pages you did not mark keep their selectable text unless you ask for every page to be flattened, and the document’s title, author and other properties are left out by default. The file never leaves your device.',
  keywords: [
    'black out text',
    'blackout pdf',
    'censor pdf',
    'hide text in pdf',
    'remove sensitive information',
    'permanently remove text',
    'redaction',
    'redact document',
    'white out pdf',
    'remove personal data',
    'sanitize pdf',
    'redact ssn',
  ],
  related: [
    'pdf/sign-pdf',
    'pdf/remove-pdf-metadata',
    'security/text-redactor',
    'pdf/flatten-pdf',
    'pdf/rasterize-pdf',
    'pdf/crop-pdf',
    'pdf/watermark-pdf',
    'pdf/pdf-to-text',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The pages are drawn by the site’s own copy of pdf.js. You drag boxes onto them, or a search reads the positions of the text the PDF stores and places a box over each match for you to check.',
    'On saving, every page with a box is drawn again at the resolution you chose, each box is painted into the picture as solid black or white, and the picture is stored as a JPEG on a new page of the same size.',
    'The result is a new document, never an edit of the old one: pages you did not mark are copied into it, each with only the pictures and forms it draws itself. A page that cannot be checked that way is flattened too.',
    'Bookmarks, attachments, scripts and links to redacted pages are not copied. With “Strip PDF metadata” on, the title, author and other properties are left out as well.',
  ],
  faq: [
    {
      q: 'Can the redacted text be recovered?',
      a: 'Not from a redacted page: it holds one picture and nothing else, so there is no text layer to select or copy and nothing under the box. What is still visible on a page is still in it, so look over each page of the saved file before you send it.',
    },
    {
      q: 'Why can I no longer select text on the redacted pages?',
      a: 'Because they are pictures now. That is what makes the redaction real. Pages without a box keep their text unless you turn on “Flatten all pages”. To make the pictures searchable again afterwards, run the saved file through an OCR tool.',
    },
    {
      q: 'Does the search find everything?',
      a: 'It finds text the PDF stores as text, including a phrase split across words. It cannot read scanned pages, text inside pictures or handwriting, and a box placed from a match is an estimate of where the letters are. Always look at the boxes and adjust them before saving.',
    },
    {
      q: 'What happens to pages I did not redact?',
      a: 'They are copied into the new file as they are, with their text and links. Pictures and forms that such a page lists but never draws are left behind, so nothing from a redacted page comes along in a shared list.',
    },
    {
      q: 'Can it redact a password-protected PDF?',
      a: 'Yes, with its password. Pages of a protected file cannot be copied, so every page of the redacted copy is saved as a picture, and the copy has no password.',
    },
    {
      q: 'What are the limits?',
      a: 'PDFs up to 200 MB and up to 2,000 boxes. Flattened pages are drawn at 150, 200 or 300 DPI; a page too large for the browser to draw at that size is drawn at the highest resolution that fits, and the tool says so.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Redact',
    intent: 'protect',
    relevance: 55,
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
