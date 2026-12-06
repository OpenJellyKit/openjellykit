import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'signature-generator',
  category: 'image',
  title: 'Signature Generator: Draw and Save as PNG or SVG',
  description:
    'Draw your signature with a mouse, finger or stylus and download it as a transparent PNG trimmed to the ink, or as a scalable SVG.',
  intro:
    'Sign with a mouse, a finger on a phone or tablet, or a stylus, and get a clean image of your handwritten signature to place in documents, contracts and email footers. The line is smoothed as you draw and gets thinner where you move quickly, or where you press lightly with a stylus that reports pressure, so it looks written rather than traced.\n\nChoose dark blue, black or any other ink and a thickness; both apply to the whole signature, so you can change them after drawing. Undo, redo and clear as often as you like. The PNG is trimmed to the ink with a little space around it and has a transparent background; the SVG stays sharp at any size. Everything happens in your browser: nothing is uploaded, and nothing is kept once you leave the page.',
  keywords: [
    'draw signature',
    'handwritten signature',
    'signature pad',
    'sign online',
    'transparent signature',
    'e-signature image',
    'signature maker',
    'autograph',
    'sign with finger',
  ],
  related: [
    'pdf/sign-pdf',
    'image/signature-extractor',
    'business/email-signature-generator',
    'image/remove-white-background',
    'image/image-resizer',
  ],
  howItWorks: [
    'Your mouse, finger or stylus is followed through Pointer Events, using every in-between position the browser reports, and each stroke is kept as points with their time and pressure.',
    'Points very close together are dropped, the small jitter of the hand is evened out, and a smooth curve is drawn through what remains, close to every point you drew.',
    'The width follows the pressure when the device really reports one. A mouse and most fingers report a constant value, so the width then follows your speed, never thinner than about a third of the thickness.',
    'Each stroke becomes a filled outline with round ends. The PNG is painted from those outlines at the height you choose, at most 4,096 pixels wide, and the SVG holds them as paths.',
  ],
  faq: [
    {
      q: 'Can I draw a signature with the keyboard or a screen reader?',
      a: 'No. Drawing needs a mouse, a finger or a stylus. Every button and setting around the drawing area works from the keyboard and is labelled, and the number of strokes is announced, but the strokes themselves cannot be made without a pointer.',
    },
    {
      q: 'Is my signature uploaded or saved anywhere?',
      a: 'No. It exists only in this page while it is open. Nothing is sent anywhere and nothing is stored, so leaving or reloading the page discards the drawing: download it before you go.',
    },
    {
      q: 'Is the image a legally valid electronic signature?',
      a: 'It is a picture of your handwritten signature. Whether placing it in a document counts as signing depends on the document and on the law where you are; some agreements need a dedicated e-signature service.',
    },
    {
      q: 'Which PNG height should I choose?',
      a: 'A height of 200 pixels suits most documents and email footers; choose 400 or 800 for print or a large placement. A very wide signature is kept to 4,096 pixels across, and the page says so when that makes the image less tall than chosen.',
    },
    {
      q: 'Why does the line get thinner when I draw fast?',
      a: 'That imitates a real pen. With a stylus that reports pressure the width follows the pressure instead, and turning off "Vary the width" gives an even line.',
    },
  ],
  produces: { kinds: ['image/png', 'image/svg+xml'] },
});
