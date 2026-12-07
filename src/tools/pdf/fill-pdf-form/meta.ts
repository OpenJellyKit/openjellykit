import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'fill-pdf-form',
  category: 'pdf',
  title: 'Fill and Flatten PDF Forms',
  description:
    'Fill in the text boxes, checkboxes, radio buttons, dropdowns and lists of a fillable PDF, then save a copy, flattened if you like.',
  intro:
    'Not every PDF viewer lets you type into a form, and some that do will not save what you typed. This tool reads the fields of a fillable PDF and shows them as a plain web form: text boxes (multi-line where the PDF allows it), checkboxes, radio groups, dropdowns and list boxes, labelled with each field’s description and the page it is on. Fill them in and save a new copy of the PDF with your answers.\n\nTurn on flattening to draw the answers into the pages and remove the fields, so the copy can no longer be changed. Read-only fields keep their values, and buttons and signature fields are never filled or cleared; flattening draws them into the page as they look.',
  keywords: [
    'fillable pdf',
    'type into pdf',
    'complete pdf form',
    'acroform',
    'flatten pdf form',
    'pdf checkbox',
    'save filled pdf',
    'pdf form filler',
  ],
  related: [
    'pdf/pdf-editor',
    'pdf/sign-pdf',
    'pdf/pdf-form-fields-inspector',
    'pdf/pdf-metadata-editor',
    'pdf/merge-pdf',
    'pdf/protect-pdf',
    'pdf/compress-pdf',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'pdf-lib reads the form in a background worker and lists every field with its type, current value, choices, limits and page.',
    'Only the fields you change are written. A text box refuses more characters than the PDF allows, and a choice must be one the field offers, unless its dropdown accepts free text.',
    'Changed text boxes, dropdowns and lists are redrawn in Helvetica. Checkboxes and radio buttons keep the PDF’s own pictures for on and off.',
    'Flattening draws every field into its page and removes the form. Without it, the copy stays fillable.',
  ],
  faq: [
    {
      q: 'Can I type names in Polish, Greek, Chinese or other scripts?',
      a: 'Yes, unless you flatten. The built-in font draws Western European text only, so values with other characters are saved in the field and the file asks the PDF reader to draw them, which mainstream readers do. Flattening must draw them itself, so it refuses those characters and names them.',
    },
    {
      q: 'Why is my PDF showing no fields?',
      a: 'Lines and boxes printed on a page are not form fields: someone has to add fields before a PDF can be filled in. Forms saved only as XFA, an older format, have no standard fields and cannot be filled here.',
    },
    {
      q: 'What happens to an XFA form?',
      a: 'When a PDF has both standard fields and an XFA copy, the XFA copy is removed from the filled file, because it would still hold the old answers in readers that prefer it.',
    },
    {
      q: 'Does it sign the document or run the form’s scripts?',
      a: 'No. Signature fields and buttons are never filled or cleared, and scripts in the form, such as calculated totals, do not run here. A total that a script would fill in must be typed. Saving a copy rewrites the file, so a digital signature already in it will no longer verify.',
    },
    {
      q: 'Is the PDF uploaded?',
      a: 'No. The file is read and saved by code running in this browser tab. Encrypted PDFs are refused; remove the protection first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Fill in the form',
    intent: 'edit',
    relevance: 60,
    boostWhen: ['hasForm'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
