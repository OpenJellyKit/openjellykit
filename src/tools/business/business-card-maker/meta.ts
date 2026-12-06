import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'business-card-maker',
  category: 'business',
  title: 'Business Card Maker',
  description:
    'Design the front and back of a business card and download a print-ready PDF with bleed, trim box and crop marks.',
  intro:
    'Type your name, role and contact details, pick a layout and your colors, and the card is laid out for you: text is sized to fit and kept inside the safe area, away from the cut. The back can carry your company name on your accent color, or a QR code that opens your website or a new email to you.\n\nWhen it looks right, download the print PDF. Each side is a page with the bleed your printer asks for, the trim and bleed boxes set, and optional crop marks outside the bleed. US, European, Japanese and Australian card sizes are included, in landscape or portrait.',
  keywords: [
    'visiting card',
    'print pdf',
    'crop marks',
    'bleed',
    'card design',
    'name card',
    'qr business card',
    'printable card',
    'card template',
  ],
  related: [
    'business/vcard-qr-code',
    'business/email-signature-generator',
    'business/label-sheet-printer',
    'social/qr-code-generator',
  ],
  howItWorks: [
    'Sizes are worked in millimetres: 3.5 × 2 in for the US, 85 × 55 mm for Europe, 91 × 55 mm for Japan, 90 × 55 mm for Australia. Text is kept 4 mm inside the cut line.',
    'Each line starts at its full size and shrinks step by step until it fits the width. A line that would need to be unreadably small is squeezed instead, and you are told which one.',
    'The PDF places each side as a 600 dpi image covering the bleed, sets the TrimBox and BleedBox that print software reads, and draws 0.25 pt black crop marks that start outside the bleed.',
    'The QR code is drawn black on a white quiet zone whatever your colors, which is what phone cameras read most reliably.',
  ],
  faq: [
    {
      q: 'What bleed should I choose?',
      a: 'Use what your printer asks for. Most ask for 3 mm (Europe) or ⅛ inch (US). Choose none only for printing on a home printer and cutting by hand, where the background should stop at the cut line.',
    },
    {
      q: 'Is the text in the PDF vector or an image?',
      a: 'An image: each side is placed as a 600 dpi picture, which is sharp at business card size and keeps any script or emoji you type exactly as the preview shows it. Print shops accept it; if yours insists on live text, use the PDF as a proof for their designer.',
    },
    {
      q: 'Can I add my logo?',
      a: 'Not yet: the back shows your company name in type on your accent color. You can put your logo on the PNG in an image editor, or use the QR back to link to your site.',
    },
    {
      q: 'Are my details uploaded?',
      a: 'No. The card is drawn and the PDF is built in this page, and your details are not put in the address bar or stored.',
    },
  ],
  produces: { kinds: ['application/pdf', 'image/png', 'image/jpeg'] },
});
