import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-attachment-extractor',
  category: 'pdf',
  title: 'PDF Attachment Extractor',
  description:
    'Find the files hidden inside a PDF, from its attachments panel and its page notes, and save each one.',
  intro:
    'A PDF can carry whole files inside it: the spreadsheet behind an invoice, the XML of an e-invoice, source data for a report, or a document attached to a comment on page 12. Many viewers tuck these away in a side panel, and some do not show them at all. Drop one or more PDFs here to get every attached file back out.\n\nBoth kinds are found: files in the document’s attachments panel and files attached to notes on its pages. Each comes back byte for byte as it was attached, under its own name, in a folder named after its PDF.',
  keywords: [
    'embedded files',
    'extract attachments',
    'zugferd',
    'factur-x',
    'portfolio',
    'attached spreadsheet',
    'file annotation',
    'paperclip',
    'unpack pdf',
  ],
  related: [
    'pdf/extract-pdf-images',
    'pdf/pdf-structure-inspector',
    'pdf/pdf-size-analyzer',
    'pdf/remove-pdf-metadata',
    'pdf/pdf-metadata-editor',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'The tool reads the document’s list of embedded files and every file attachment note on its pages. A file listed in both places is taken once.',
    'Each file is unpacked from the compressed form PDFs store it in and given a safe name: folders in the name are dropped and characters that some systems refuse are replaced.',
  ],
  faq: [
    {
      q: 'Is it safe to open the files that come out?',
      a: 'This tool only unpacks them; it does not open or run anything. An attachment can be any kind of file, though, including a program or a document with macros, so treat it as you would an email attachment from the same sender.',
    },
    {
      q: 'What if the PDF has no attachments?',
      a: 'The file is marked with a message saying so, and nothing is downloaded. The file list shows how many attachments each PDF has before you start.',
    },
    {
      q: 'Can it extract from a password-protected PDF?',
      a: 'No. An encrypted file is refused with a message saying so. Remove the password first.',
    },
    {
      q: 'Does it extract the images or text of the pages?',
      a: 'No, only files attached to the PDF. Use the image extractor or the text converter for what is drawn on the pages.',
    },
    {
      q: 'How large can the files be?',
      a: 'Each PDF can be up to 500 MB, and its attachments may unpack to at most 1 GB in all.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Save attachments',
    intent: 'extract',
    relevance: 30,
    boostWhen: ['hasAttachments'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['*'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
