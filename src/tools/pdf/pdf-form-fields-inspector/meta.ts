import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-form-fields-inspector',
  category: 'pdf',
  title: 'PDF Form Fields Inspector',
  description:
    'List every fillable field in a PDF form with its name, type, value, default, flags and page, then export the list as JSON or CSV.',
  intro:
    'Before a PDF form can be filled by a script, a mail merge or a document workflow, you need the exact name of every field, what kind of field it is and which choices it accepts. This tool reads the form of a PDF and lists each field: its full name, its type (text, checkbox, radio group, dropdown, list box, button or signature), its current and default value, flags such as required, read-only and multiline, any character limit, and the page it sits on.\n\nThe list downloads as JSON, with the choices of every radio group, dropdown and list box, or as CSV for a spreadsheet. Nothing in the PDF is changed.',
  keywords: [
    'acroform',
    'list pdf fields',
    'pdf field names',
    'form field export',
    'pdf form to json',
    'pdf form to csv',
    'fillable pdf fields',
    'pdf form automation',
  ],
  related: [
    'pdf/fill-pdf-form',
    'pdf/pdf-structure-inspector',
    'pdf/pdf-metadata-editor',
    'pdf/pdf-font-inspector',
    'data/json-to-csv',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The PDF is opened with pdf-lib in a background worker, so a large file cannot freeze the page.',
    'Each field of the interactive form (AcroForm) is read in the order the form lists it, with its full dotted name, its type, its value and default, and its flags.',
    'The pages are found from where each field’s widgets sit, so a field shown on several pages lists them all.',
    'JSON keeps every fact with stable ids for types and flags. CSV puts one field per row and joins lists with semicolons.',
  ],
  faq: [
    {
      q: 'Why does my PDF show no fields?',
      a: 'Lines and boxes printed on a page are not form fields: someone has to add fields before a PDF can be filled in. A form saved as XFA only, an older format some government forms use, has no standard fields either, and the tool says so.',
    },
    {
      q: 'What do the flags mean?',
      a: 'They are the field flags of the PDF specification. Required fields must be filled before submitting, read-only fields cannot be changed, a comb field spreads its characters into equal boxes, and an editable dropdown accepts text that is not among its choices.',
    },
    {
      q: 'Why do some CSV cells start with an apostrophe?',
      a: 'A cell starting with =, +, - or @ would run as a formula when the file opens in a spreadsheet program. The apostrophe keeps it as text. The JSON file has every value exactly as the PDF stores it.',
    },
    {
      q: 'Can it read encrypted PDFs?',
      a: 'No. An encrypted PDF is refused with a message; remove the protection first. The tool lists up to 5,000 fields and says so when a form has more.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'List form fields',
    intent: 'inspect',
    relevance: 15,
    boostWhen: ['hasForm'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/json', 'text/csv'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
