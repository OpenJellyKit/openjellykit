import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'qr-code-generator',
  category: 'social',
  title: 'QR Code Generator',
  description:
    'Make a QR code for a link or any text, set its size, colors and margin, and download it as a PNG for screens or an SVG for print.',
  intro:
    'Turn a web address or any short text into a QR code that phone cameras can scan. Adjust the size, colors and quiet margin, then download a PNG for screens or an SVG that stays sharp at any print size.\n\nThe code is generated in your browser and contains exactly what you typed. There is no redirect service in the middle, so it does not expire and nobody can track who scans it.',
  keywords: [
    'qr code',
    'qr generator',
    'create qr code',
    'qr code maker',
    'link to qr',
    'url qr code',
    'scan code',
    'barcode',
    'svg qr code',
  ],
  related: [
    'social/social-image-resizer',
    'code/utm-link-builder',
    'image/image-resizer',
    'code/base64',
  ],
  howItWorks: [
    'Your text is encoded into the QR standard’s grid of dark and light modules, with extra error-correction data so the code still scans when partly obscured.',
    'The grid is drawn with whole-pixel modules, so edges are crisp, and surrounded by a quiet margin that scanners need to find the code.',
    'PNG suits screens and documents. SVG is a vector format, ideal for print and signage at any size.',
  ],
  faq: [
    {
      q: 'Do these QR codes expire?',
      a: 'No. The content is stored in the pattern itself, not on a server. A code for a web address works for as long as that address does.',
    },
    {
      q: 'Which error correction level should I choose?',
      a: 'Medium is right for most uses. Choose High if the code will be printed small, placed on a curved or rough surface, or have a logo placed over its centre, at the cost of a denser pattern.',
    },
    {
      q: 'Can I use custom colors?',
      a: 'Yes, but keep strong contrast with a dark pattern on a light background. Inverted or low-contrast codes fail on many phone cameras.',
    },
    {
      q: 'How much text fits?',
      a: 'About 2,950 plain letters, digits and punctuation marks at the lowest error correction, and about 1,270 at the highest. Accented letters and non-Latin scripts take two or three times the space of a plain letter and emoji usually four times or more, while a code made of digits alone holds up to 7,089. Shorter content gives a simpler code that scans faster and from further away.',
    },
  ],
});
