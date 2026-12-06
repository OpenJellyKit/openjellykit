import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-steganography',
  category: 'security',
  title: 'Image Steganography',
  description:
    'Hide a text message inside an image’s pixels, optionally encrypted with a password, and reveal it again later.',
  intro:
    'Steganography hides the fact that there is a message at all. This tool writes your text into the lowest bit of each pixel’s colour values, a change of at most one step in 255 that the eye cannot see, and saves the result as a PNG. Open that PNG here again to read the message back.\n\nAdd a password and the message is encrypted with AES-256 before it is hidden, so that someone who suspects a message still cannot read it. Everything happens on your device: the image, the message and the password are never uploaded.',
  keywords: [
    'hide text in image',
    'hidden message',
    'stego',
    'lsb',
    'least significant bit',
    'secret message',
    'decode hidden message',
    'invisible watermark',
  ],
  related: [
    'security/encrypt-text',
    'security/decrypt-text',
    'security/exif-remover',
    'security/password-generator',
    'image/image-converter',
  ],
  howItWorks: [
    'The image is decoded and every fully opaque pixel offers three bits: the lowest bit of its red, green and blue values. Partly transparent pixels are left untouched, because browsers cannot store their colours exactly.',
    'The message, as UTF-8 text, goes in after a short header that marks it and records its length, followed by a check value, so damage or a missing message is detected instead of returning garbage.',
    'With a password, the text is first encrypted with AES-256-GCM using a key derived by PBKDF2-SHA-256 with 600,000 iterations and a random salt, the same scheme as this site’s text encryption tools.',
    'The result is saved as a lossless PNG and read back once before it is offered, to prove the message survives.',
  ],
  faq: [
    {
      q: 'Why does my message disappear when I send the image?',
      a: 'Any lossy saving destroys it: JPEG, resizing, screenshots, and messaging apps or social networks that recompress what you upload. Send the PNG file itself, for example as an email attachment or a file transfer.',
    },
    {
      q: 'Can someone tell that the image holds a message?',
      a: 'Not by looking at it. Statistical tests on the lowest bits can reveal that something was hidden, though, so use a password: then a suspected message still cannot be read.',
    },
    {
      q: 'How long can the message be?',
      a: 'Each fully opaque pixel holds three bits, so a 1000 × 1000 photo has room for about 370,000 bytes. A message here can be up to 100,000 characters, and the tool shows how much of it fits in the image you choose. Images are limited to what the browser can draw, about 16 million pixels on iPhones.',
    },
    {
      q: 'Can it read messages hidden by other programs?',
      a: 'No. Steganography tools each use their own layout, and this one reads only what it wrote. It reports that no message was found rather than showing random characters.',
    },
  ],
  accepts: {
    kinds: ['image/png', 'image/jpeg', 'image/webp', 'image/bmp'],
    maxFiles: 1,
    action: 'Hide or reveal a message',
    intent: 'protect',
    relevance: 10,
    bestFor: ['image/png'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 100 * 1024 * 1024 },
});
