import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-link-extractor',
  category: 'pdf',
  title: 'PDF Link Extractor with CSV Export',
  description:
    'List every link in a PDF with its page number: clickable links, jumps between pages and addresses typed in the text, ready to download as CSV.',
  intro:
    'Checking a report before it goes out, auditing a contract for the sites it points to, or collecting the references from a paper? Drop the PDF and get every link in it, page by page.\n\nThe list covers clickable links, links that jump to another page of the same document, and web and email addresses that are only typed in the text. Show each link where it occurs, or each address once with all the pages it appears on, and download the list as a CSV file for a spreadsheet. The PDF is read on your device and never uploaded.',
  keywords: [
    'extract urls from pdf',
    'list hyperlinks',
    'pdf urls',
    'check links in pdf',
    'link audit',
    'export links csv',
    'find email addresses in pdf',
    'pdf references',
    'link checker',
  ],
  related: [
    'pdf/pdf-to-text',
    'pdf/pdf-structure-inspector',
    'pdf/pdf-attachment-extractor',
    'pdf/pdf-word-counter',
    'pdf/pdf-font-inspector',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened with the site’s own copy of pdf.js. Each page’s link annotations are read: web and email addresses, jumps to other pages, and actions such as running a script or opening a file.',
    'The page’s text is rebuilt into lines and searched for addresses starting with http, https, ftp or www, and for email addresses.',
    'An address that is both typed and clickable on the same page is listed once, as the link.',
    'The CSV uses commas and a header row. A cell a spreadsheet would treat as a formula is written with a leading apostrophe so that it is shown, not run.',
  ],
  faq: [
    {
      q: 'Does it check whether the links still work?',
      a: 'No. Checking would mean contacting every address, and this tool never sends anything over the network. It lists the links so you can check them yourself.',
    },
    {
      q: 'Why is an address in the text missing or cut short?',
      a: 'Addresses are found line by line, so one that wraps onto a second line is found only up to the line break. Addresses without http, https, ftp or www in front (such as a bare domain name) are not recognised in text.',
    },
    {
      q: 'What do the "Other" and "File" links mean?',
      a: 'They run a reader action, a script or open a file instead of going to a web page. They are listed so that you can see them; treat them with care in documents you do not trust.',
    },
    {
      q: 'Does it work with scanned or password-protected PDFs?',
      a: 'A scan has no text, so only its clickable links are found. Password-protected PDFs are refused; remove the password first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'List links',
    intent: 'extract',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
