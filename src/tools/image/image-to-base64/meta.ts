import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-to-base64',
  category: 'image',
  title: 'Image to Base64',
  description:
    'Turn an image into a Base64 data URI with a ready-to-paste HTML img tag, CSS background rule and raw Base64 text.',
  intro:
    'Embedding a small icon, logo or placeholder straight into HTML, CSS, an email template or a JSON file saves a separate download. Drop an image and copy whichever form you need: the full data URI, an img tag with your alt text, a CSS background-image rule or the bare Base64.\n\nThe MIME type is read from the file’s own bytes rather than its name, so a PNG that was renamed .jpg is still labelled correctly. The page also shows how much larger the text is than the file, and warns when an image is big enough that a separate file would serve better.',
  keywords: [
    'data uri',
    'data url',
    'base64 encode',
    'embed image',
    'inline image',
    'img src',
    'css background',
    'png to base64',
    'jpg to base64',
    'svg to base64',
    'email template',
  ],
  related: [
    'code/base64',
    'image/image-to-ico',
    'image/image-compressor',
    'image/image-converter',
    'image/image-dimensions',
  ],
  howItWorks: [
    'The file is read on your device and its first bytes are checked to tell which image format it really is.',
    'Its bytes are encoded with the standard Base64 alphabet (RFC 4648), with = padding and no line breaks, and prefixed with data:, the MIME type and ;base64, to make the data URI.',
    'The HTML tag escapes your alt text so quotes and angle brackets cannot break the markup.',
  ],
  faq: [
    {
      q: 'How much bigger does an image get?',
      a: 'Base64 turns every 3 bytes into 4 characters, so the text is about 33% larger than the file, plus a short prefix. The page shows the exact figure for your image.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 2 MB are taken. Past about 10 KB the page suggests a separate file instead, because a large data URI cannot be cached on its own and slows down the page or stylesheet that holds it.',
    },
    {
      q: 'Is the image changed or compressed?',
      a: 'No. The file’s bytes are encoded exactly as they are. To make the result shorter, compress or resize the image first.',
    },
    {
      q: 'Can I decode Base64 back into an image?',
      a: 'Not on this page. The Base64 tool decodes text back into the original bytes.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    maxFiles: 1,
    action: 'Encode as Base64',
    intent: 'convert',
    relevance: 30,
    boostWhen: ['small'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxInputBytes: 2 * 1024 * 1024, warnBytes: 512 * 1024 },
});
