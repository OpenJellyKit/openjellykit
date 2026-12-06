import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'base64',
  category: 'code',
  title: 'Base64 Encoder & Decoder',
  description:
    'Encode text to Base64 or decode it back as you type, with full Unicode support through UTF-8 and the URL-safe alphabet understood.',
  intro:
    'Convert text to Base64 and back again as you type. Encoding handles any Unicode text, including emoji and non-Latin scripts, by going through UTF-8 first. Decoding is forgiving: it accepts the URL-safe alphabet, missing padding and stray line breaks.\n\nIf the decoded bytes turn out not to be text, such as an image or a key, they are shown as hexadecimal instead of a garbled string.',
  keywords: [
    'base64',
    'b64',
    'encode',
    'decode',
    'base64url',
    'url safe',
    'binary to text',
    'data uri',
    'atob',
    'btoa',
  ],
  related: [
    'code/jwt-decoder',
    'code/json-formatter',
    'security/hash-generator',
    'code/url-encoder',
    'image/image-to-base64',
    'image/base64-to-image',
  ],
  howItWorks: [
    'To encode, your text is first turned into UTF-8 bytes, then every three bytes become four characters from the Base64 alphabet.',
    'To decode, whitespace is ignored, URL-safe characters are mapped back to the standard alphabet and padding is restored before the bytes are read as UTF-8 text.',
    'The swap button moves the result into the input and flips the direction, which makes round-trip checks quick.',
  ],
  faq: [
    {
      q: 'Is Base64 a form of encryption?',
      a: 'No. It is an encoding that anyone can reverse instantly. It makes binary data safe to place in text, but it hides nothing.',
    },
    {
      q: 'What is the URL-safe variant?',
      a: 'It replaces + with - and / with _ and usually drops the = padding, so the result can sit in a URL or file name without escaping. JSON Web Tokens use it.',
    },
    {
      q: 'Why did my decoded text come out as hexadecimal?',
      a: 'The Base64 you pasted decodes to bytes that are not valid UTF-8 text, which usually means it represents a file or a key rather than a message. The hexadecimal view shows those bytes faithfully.',
    },
    {
      q: 'How much text can it handle?',
      a: 'Up to 5 MB of text at a time, which is far more than a token, a header or a configuration value needs. Very long input is still converted on your device, so the only cost is a moment of work for your browser.',
    },
    {
      q: 'Can I turn an image or file into Base64?',
      a: 'This tool works on text. To encode a picture as a data URI for CSS or HTML, use Image to Base64; to turn Base64 back into a picture, use Base64 to Image Decoder. Both also run entirely in your browser.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Encode as Base64',
    intent: 'convert',
    relevance: 15,
    boostWhen: ['small'],
    text: ['base64'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
