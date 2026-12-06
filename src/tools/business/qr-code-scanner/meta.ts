import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'qr-code-scanner',
  category: 'business',
  title: 'QR Code Scanner',
  description:
    'Read a QR code from a screenshot or photo and see exactly what it holds, with links shown but never opened.',
  intro:
    'Drop, paste or choose a picture with a QR code in it, and this tool shows what the code contains before you act on it. Web links are shown with the site they really lead to and are never opened; Wi-Fi codes show the network name and password; contact cards, email, phone, text message and location codes are laid out field by field.\n\nIt also points out what deserves a second look: links that are not encrypted, site names written with lookalike letters, addresses that hide their destination, codes that would start an app, and two-factor keys that should stay private. The picture is read in this page and never uploaded. Scanning with a live camera is not available here yet; take a photo instead.',
  keywords: [
    'qr reader',
    'decode qr',
    'read qr from image',
    'qr from screenshot',
    'check qr link',
    'safe qr scan',
    'wifi qr password',
    'scan qr online',
  ],
  related: [
    'social/qr-code-generator',
    'business/wifi-qr-code',
    'business/vcard-qr-code',
    'business/barcode-generator',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The picture is decoded in this page. Where the browser has a built-in QR reader it is used first; otherwise, or when it finds nothing, a bundled decoder reads the pixels in a background worker.',
    'Big photos are read at up to 1,600 pixels on the long side, then again at 800, which finds both small codes in large photos and large codes that fill the frame. Light-on-dark codes are read too.',
    'The decoded text is then recognised as a link, Wi-Fi network, contact card (vCard or MeCard), email, phone number, text message, location or two-factor key, and split into its parts.',
    'Nothing is followed or opened. The raw contents are always shown underneath, with a copy button.',
  ],
  faq: [
    {
      q: 'Is it safe to scan a code from an unknown source here?',
      a: 'Reading a code here does nothing but show its text: links are not opened and apps are not started. It is a good way to check a code from a poster, parcel or parking meter before you visit what it points to.',
    },
    {
      q: 'Why can it not find the code in my picture?',
      a: 'The code needs all four corners in the picture, a little light border around it and reasonably sharp focus. Crop closer, avoid glare and try again. Only QR codes are read, not other barcodes, and only one code is read per picture unless the browser has its own reader.',
    },
    {
      q: 'Can I use my camera?',
      a: 'Not live yet. On a phone, choosing a file usually offers to take a photo, which works just as well. On a computer, take a screenshot of the code and paste it.',
    },
    {
      q: 'Which pictures can it open?',
      a: 'PNG, JPEG, WebP, GIF and other formats your browser displays, up to 50 MB. iPhone HEIC photos open in every browser, decoded on this device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Read QR code',
    intent: 'extract',
    relevance: 45,
    boostWhen: ['containsQr'],
    demoteWhen: ['undecodable'],
  },
  limits: { maxInputBytes: 50 * 1024 * 1024 },
});
