import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/image-steganography', {
  mode: 'Mode',
  hide: 'Hide a message',
  reveal: 'Reveal a message',
  message: 'Message to hide',
  messagePlaceholder: 'Type the text to hide in the image',
  password: 'Password (optional)',
  passwordHelp:
    'When hiding, a password encrypts the message with AES-256 first. When revealing, enter the password it was hidden with.',

  image: 'Image',
  dropTitleHide: 'Drop the image to hide a message in',
  dropTitleReveal: 'Drop the PNG that holds a message',
  dropHint: 'PNG works best. JPEG, WebP and BMP are read, and the result is always a PNG.',
  imageAlt: (name: string) => `Preview of ${name}`,
  imageInfo: (width: number, height: number) =>
    `${formatNumber(width, 0)} × ${formatNumber(height, 0)} pixels`,
  capacity: (bytes: number) =>
    `Room for about ${pluralize(bytes, 'character')} of plain English text, fewer for accented letters, other scripts and emoji.`,
  used: (bytes: number, available: number) =>
    `This message takes ${formatNumber(bytes, 0)} of ${formatNumber(available, 0)} bytes.`,

  hideButton: 'Hide message',
  revealButton: 'Reveal message',
  working: 'Working…',
  encrypting: 'Encrypting and hiding…',
  decrypting: 'Finding and decrypting…',
  result: 'Result',
  hidden: 'The message is hidden. Download the PNG and share that file as it is.',
  hiddenEncrypted:
    'The message is encrypted and hidden. Download the PNG and send the password separately.',
  keepPng:
    'Send the file itself, not a screenshot or a photo of it. Messaging apps and social networks recompress images, which wipes the message out.',
  download: 'Download PNG',
  revealed: 'Hidden message found.',
  revealedEncrypted: 'Encrypted message found and decrypted.',
  revealedText: 'Hidden message',
  nothingYet: 'Choose an image to begin',
  nothingYetHint:
    'Hide text in a picture’s pixels, invisibly, or reveal text hidden here before. Everything happens on this device.',
  clearImage: 'Choose another image',

  enterMessage: 'Type a message to hide.',
  tooLong: (needed: number, available: number) =>
    `The message needs ${formatNumber(needed, 0)} bytes but this image has room for ${formatNumber(available, 0)}. Use a larger image or a shorter message.`,
  noMessage:
    'No hidden message was found. The image may not contain one, or it was re-saved, resized or compressed (as JPEG and messaging apps do), which destroys it.',
  needsPassword: 'This message is encrypted. Enter the password it was hidden with.',
  canvasNoisy:
    'This browser is altering image pixels as they are read, a protection against tracking used in private windows and by some privacy settings. Hidden messages cannot be read or written exactly here: try a normal window or another browser.',
  noImage: 'Choose an image first.',
});
