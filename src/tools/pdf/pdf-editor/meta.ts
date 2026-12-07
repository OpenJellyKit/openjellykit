import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-editor',
  category: 'pdf',
  title: 'Edit PDF',
  description:
    'Add text, highlights, freehand drawings, shapes, arrows and whiteout boxes to any page of a PDF, then save an edited copy. Nothing is uploaded.',
  intro:
    'Open a PDF and write on it. Click anywhere to type a note, a correction or an answer in a form that has no fields; drag a highlighter across a line; circle a figure, point an arrow at it or draw freehand with a mouse, a finger or a pen. A whiteout box covers a mistake or an old value so you can type the right one over it. Every edit can be selected again, moved, resized, restyled or removed, with undo and redo for every step.\n\nThe saved copy keeps everything the original had: its text can still be selected and searched, its links still work, and pages you did not touch are not changed. Your edits are written on top as real text and vector shapes, so they stay sharp at any zoom and in print. The file is opened, edited and saved by your own browser and never sent anywhere.',
  keywords: [
    'pdf editor',
    'annotate pdf',
    'write on pdf',
    'type on pdf',
    'add text to pdf',
    'highlight pdf',
    'draw on pdf',
    'mark up pdf',
    'pdf markup',
    'whiteout pdf',
    'add shapes to pdf',
    'add arrow to pdf',
    'fill pdf without fields',
    'pdf annotator',
    'correct pdf',
  ],
  related: [
    'pdf/redact-pdf',
    'pdf/sign-pdf',
    'pdf/compare-pdfs',
    'pdf/fill-pdf-form',
    'pdf/watermark-pdf',
    'pdf/add-image-to-pdf',
    'pdf/pdf-page-organizer',
    'pdf/rasterize-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The pages are drawn by the site’s own copy of pdf.js so you can see where you are working. The file is read from your device; nothing is sent anywhere.',
    'Each edit is kept as a position in fractions of its page, so it sits on the same spot at any zoom, on turned pages and on pages whose visible area is cropped.',
    'Text is measured with the same font figures the saved file uses, so a line wraps and ends in the copy exactly where it did on screen.',
    'On saving, pdf-lib writes each edit onto its page in a background worker: text in Helvetica, Times or Courier, shapes and drawings as vector paths, highlights as a see-through fill that darkens what is under it. The rest of the file is kept as it was.',
  ],
  faq: [
    {
      q: 'Can I change the text that is already in the PDF?',
      a: 'Not directly. A PDF stores its text as positioned glyphs rather than as editable paragraphs, so this tool does not rewrite it. To correct something, cover it with a whiteout box and type the new text on top. The copy looks corrected, but see the next question before using that for anything confidential.',
    },
    {
      q: 'Does whiteout remove what it covers?',
      a: 'No. A whiteout box is a cover: the text under it is still inside the file and can be copied, searched or uncovered by anyone who removes the box. To take information out of a document for good, use the Redact PDF tool, which rebuilds the page without it.',
    },
    {
      q: 'Does my document get uploaded?',
      a: 'No. The PDF and the edited copy stay in this browser tab. The file is read from your device and written back to it; nothing is sent to a server.',
    },
    {
      q: 'Which fonts and characters can I type?',
      a: 'Helvetica, Times and Courier, regular or bold, from 8 to 72 points. They cover Western European text and common punctuation, and are written as real, selectable text. Anything else (other scripts, symbols such as ✓, emoji) is placed as a small picture drawn with a font on your device, and the tool says so when you save.',
    },
    {
      q: 'Can it edit a password-protected PDF?',
      a: 'It opens one with its password, but a protected file cannot be written into. The edited copy is then saved as page pictures at 200 DPI with your edits on top and without the password, so its original text can no longer be selected. To keep the text, remove the protection first with the Unlock PDF tool.',
    },
    {
      q: 'What are the limits?',
      a: 'PDFs up to 200 MB, up to 2,000 edits in one document and 5,000 characters in one text box. Saving a copy rewrites the file, so a certificate-based digital signature already in it no longer verifies in the copy; the tool tells you when that applies. The original file is never changed.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Edit',
    intent: 'edit',
    relevance: 78,
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
