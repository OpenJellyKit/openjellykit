import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'invert-pdf-colors',
  category: 'pdf',
  title: 'Invert PDF Colors for Dark Mode Reading',
  description:
    'Make a dark-mode copy of a PDF for reading at night: invert its colors or set your own background and text colors for every page.',
  intro:
    'A bright white page is hard on the eyes in a dark room, and not every reader on every device has a night mode. This tool makes a copy of the PDF that is dark wherever you open it: on a phone, an e-reader or a laptop.\n\nChoose a plain negative, a soft dark gray, a warm low-blue style or your own two colors. Each page is redrawn as an image in the new colors, so the copy is for reading, not editing: its text can no longer be selected or searched. Keep the original for that. The work happens in your browser and the file is never uploaded.',
  keywords: [
    'dark mode pdf',
    'night mode pdf',
    'negative pdf',
    'black background pdf',
    'reverse pdf colors',
    'eye strain',
    'reading at night',
    'white text on black',
    'e-reader',
  ],
  related: [
    'pdf/grayscale-pdf',
    'pdf/rasterize-pdf',
    'pdf/pdf-to-images',
    'pdf/compress-pdf',
    'image/image-to-text',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each page is drawn at the chosen resolution with the site’s own copy of pdf.js, on a white background.',
    'Inverted turns every color into its opposite, so photos look like film negatives. Dark gray, Warm night and Custom first take each pixel’s gray, then place it between the two colors: white paper becomes the background color and black text becomes the text color.',
    'The pages are saved as JPEG images at the chosen quality and put into a new PDF with the original page sizes.',
  ],
  faq: [
    {
      q: 'Why can I no longer select the text?',
      a: 'Every page is redrawn as a picture so that it looks dark in any reader, including those that would ignore color changes made any other way. Keep the original file for searching and copying.',
    },
    {
      q: 'Which style is easiest on the eyes?',
      a: 'Dark gray avoids the glare of pure white on pure black, and Warm night also cuts blue light. Inverted is the exact negative, which suits diagrams and line drawings but turns photos into negatives.',
    },
    {
      q: 'Why is the copy larger than the original?',
      a: 'Pictures of pages take more space than text. Choose 100 DPI and a lower quality for a smaller file; 150 DPI reads well on most screens.',
    },
    {
      q: 'Does it work with password-protected PDFs?',
      a: 'No. Password-protected PDFs are refused; remove the password first and use the unlocked copy.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Dark-mode version',
    intent: 'convert',
    relevance: 15,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 60 * 1024 * 1024 },
});
