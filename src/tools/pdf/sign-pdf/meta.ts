import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sign-pdf',
  category: 'pdf',
  title: 'Sign PDF',
  description:
    'Draw, type or upload your signature, place it on any page of a PDF, add the date and save a signed copy without the file ever leaving your device.',
  intro:
    'A contract, a tax form or a consent letter usually needs one thing from you: a signature in the right place. Open the PDF here, make your signature by drawing it with a mouse, finger or pen, typing your name in a handwriting style, or uploading a photo of it, then click the page where it belongs. Drag it into position, resize it from a corner, add today’s date beside it, and repeat on as many pages as you need.\n\nThe signed copy keeps everything the original had: its text can still be selected and searched, its links still work and untouched pages are not changed. Nothing is uploaded, which matters for the documents people sign: the file is opened, signed and saved by your own browser.',
  keywords: [
    'esign',
    'e-signature',
    'electronic signature',
    'add signature to pdf',
    'sign documents',
    'sign contract',
    'sign form',
    'fill and sign',
    'handwritten signature',
    'draw signature',
    'signature with date',
    'sign without printing',
    'initials',
  ],
  related: [
    'pdf/pdf-editor',
    'pdf/fill-pdf-form',
    'pdf/redact-pdf',
    'image/signature-extractor',
    'image/signature-generator',
    'pdf/pdf-date-stamp',
    'pdf/watermark-pdf',
    'pdf/rasterize-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The pages are drawn by the site’s own copy of pdf.js so you can see where you are signing. The file is read from your device; nothing is sent anywhere.',
    'A drawn signature is smoothed into ink that thins where the pen moves fast. A typed one is drawn with a handwriting-like font already on your device. An uploaded one can have its light paper made transparent.',
    'Each signature and date becomes a small PNG with a transparent background. You place it by clicking the page, then move or resize it with the pointer or the keyboard.',
    'On saving, pdf-lib writes each picture onto its page at the exact spot, allowing for the page’s crop box and rotation, in a background worker. The rest of the file is kept as it was.',
  ],
  faq: [
    {
      q: 'Is this a legally binding digital signature?',
      a: 'It places a picture of your signature on the page, the electronic equivalent of signing with a pen. It is not a certificate-based (cryptographic) digital signature, which proves who signed and that nothing changed since. Many everyday documents accept a signature image; where a certificate is required, the other party will say so.',
    },
    {
      q: 'Does my document get uploaded?',
      a: 'No. The PDF, your signature and the signed copy stay in this browser tab. The file is read from your device and written back to it; nothing is sent to a server.',
    },
    {
      q: 'Can I sign several pages or place more than one signature?',
      a: 'Yes. Move between pages with the arrows above the document and place a signature wherever one is needed, up to 500 items in all. Each one can be moved, resized or removed on its own, and the list beside the document shows them all.',
    },
    {
      q: 'Can it sign a password-protected PDF?',
      a: 'It opens one with its password, but a protected file cannot be written into. The signed copy is then saved as page pictures at 200 DPI without the password, so its text can no longer be selected. To keep the text, remove the protection first with the Unlock PDF tool and sign that copy.',
    },
    {
      q: 'Will signing break a digital signature the PDF already has?',
      a: 'Yes. Saving a copy rewrites the file, so a certificate-based signature already in it no longer verifies in the copy. The tool tells you when that applies. The original file is never changed.',
    },
    {
      q: 'What are the limits?',
      a: 'PDFs up to 200 MB, and signature pictures up to 25 MB in PNG, JPG, WebP or HEIC. Typed styles use fonts on your device, so they can look different on another computer; the saved copy always matches what you saw.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Sign',
    intent: 'edit',
    relevance: 75,
    boostWhen: ['hasForm'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
