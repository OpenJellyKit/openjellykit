import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/text-to-pdf', {
  // Options
  format: 'Write in',
  plainText: 'Plain text',
  markdown: 'Markdown',
  html: 'HTML',
  paper: 'Page size',
  orientation: 'Orientation',
  portrait: 'Portrait',
  landscape: 'Landscape',
  margin: 'Margins',
  mm: 'mm',
  pt: 'pt',
  fontSize: 'Font size',
  lineHeight: 'Line spacing',
  font: 'Font',
  proportional: 'Proportional',
  monospace: 'Monospace',
  fontHelp: 'Monospace keeps columns lined up, as in a terminal.',
  lineBreaks: 'Line breaks',
  keepBreaks: 'Keep as typed',
  joinLines: 'Join into paragraphs',
  lineBreaksHelp:
    'Joining suits text wrapped at a fixed width; a blank line still starts a paragraph.',
  pageNumbers: 'Page numbers',
  noNumbers: 'None',
  numberOnly: '1, 2, 3',
  numberOfTotal: 'Page 1 of 5',
  pageNumberTemplate: 'Page {page} of {pages}',
  pageNumberOnly: '{page}',

  // Panes and actions
  source: 'Text',
  sourceLabel: 'Text to turn into a PDF',
  placeholderText: 'Type or paste text, or open a file.',
  placeholderMarkdown: 'Type or paste Markdown, or open a .md file.',
  placeholderHtml: 'Paste HTML, or open an .html file.',
  openFile: 'Open a text, Markdown or HTML file',
  openFileHint: 'Its contents replace the text above.',
  loadSample: 'Load a sample',
  clear: 'Clear',
  options: 'Page and text',
  images: 'Images',
  imagesHint:
    'Images the document names (such as photo.jpg) are taken from here. Nothing is fetched from the web.',
  dropImages: 'Add images',
  removeImage: (name: string) => `Remove ${name}`,
  customFont: 'Font for other scripts',
  customFontHint:
    'Optional. The built-in font covers Latin, Greek and Cyrillic. Add a TTF or OTF font for other characters, such as Chinese or Japanese.',
  dropFont: 'Add a TTF or OTF font',
  removeFont: 'Remove the font',
  result: 'PDF',
  makePdf: 'Make PDF',
  makeAgain: 'Make PDF again',
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,
  // The result bar. Its name tells it apart from the pane it sits in.
  resultBar: 'Save or share the PDF',
  pdfReady: 'PDF ready',
  staleNote: 'Made before the text or options changed.',
  making: 'Making the PDF…',
  cancel: 'Cancel',
  download: 'Download PDF',
  emptyTitle: 'Nothing to convert yet',
  emptyHint: 'Add some text, choose the page options, then make the PDF.',
  stale: 'The text or options changed after this PDF was made. Make it again to update it.',
  summary: (pages: number, bytes: number) => `${pluralize(pages, 'page')}, ${formatBytes(bytes)}`,
  previewAlt: (pages: number) => `Preview of page 1 of ${pages}`,
  previewFailed: 'The preview could not be drawn, but the PDF is ready to download.',
  loadingFonts: 'Loading fonts…',
  layingOut: 'Laying out pages…',
  nothingToWrite: 'There is no text to put in the PDF.',
  tooManyImages: (limit: number) => `Add at most ${limit} images.`,
  notAFont: (name: string) => `${name} is not a TTF or OTF font.`,
  remoteImages: (count: number) =>
    `${pluralize(count, 'image')} on the web left out: this tool never fetches anything.`,
  missingImages: (count: number) =>
    `${pluralize(count, 'image')} named in the document but not added under Images left out.`,
  unreadableImages: (count: number) =>
    `${pluralize(count, 'image')} that could not be read left out.`,

  // Sample text, one per format
  sampleText: `Meeting notes, 4 March

Present: Ana, Bruno, Chen, Dagmar

1. The new office opens on 1 April. Desks are assigned by team; ask Bruno if yours is missing.
2. Expenses over €500 now need two approvals.
3. Next meeting: Thursday at 10:00.

Ana will circulate the floor plan by Friday.`,
  sampleMarkdown: `# Quarterly update

Revenue grew **12%** on the previous quarter, led by the *subscription* plans.

## Highlights

- Launched the mobile app in three markets
- Cut average support response time to 4 hours
  - Weekend cover added in May

## Figures

| Region | Revenue | Change |
| :-- | --: | --: |
| Europe | €1.2 m | +9% |
| Americas | €0.8 m | +17% |

> Next quarter we focus on retention.

- [x] Publish the report
- [ ] Plan the Q3 review

More at [our website](https://example.com).
`,
  sampleHtml: `<h1>Welcome pack</h1>
<p>Everything you need for your <strong>first week</strong>.</p>
<h2>Day one</h2>
<ol>
  <li>Collect your badge at reception.</li>
  <li>Meet your buddy at <em>10:00</em>.</li>
</ol>
<h2>Useful contacts</h2>
<table>
  <tr><th>Team</th><th>Email</th></tr>
  <tr><td>IT help</td><td><a href="mailto:it@example.com">it@example.com</a></td></tr>
  <tr><td>People</td><td><a href="mailto:people@example.com">people@example.com</a></td></tr>
</table>
<blockquote><p>Ask questions early. Everyone was new once.</p></blockquote>`,
});
