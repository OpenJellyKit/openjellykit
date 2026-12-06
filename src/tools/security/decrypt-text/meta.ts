import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders security/encrypt-text with the direction set to
 * decrypt. It has no code of its own.
 */
export default defineTool({
  slug: 'decrypt-text',
  category: 'security',
  title: 'Decrypt Text',
  description:
    'Paste a password-encrypted block of text, enter the password, and read the original message; a wrong password or altered block is reported.',
  intro:
    'Someone sent you a block of letters and digits made with the text encryption tool, and the password to go with it. Paste the block, type the password, and the message appears.\n\nThe block is checked before anything is shown: a wrong password, a missing piece or a single altered character is reported as such, never turned into a wrong message.',
  keywords: [
    'decode with password',
    'unlock message',
    'aes decrypt',
    'open secret message',
    'read encrypted note',
    'password protected text',
  ],
  faq: [
    {
      q: 'It says the password is wrong, but I am sure it is right. What now?',
      a: 'Passwords are exact: check capital letters, spaces at either end and look-alike characters. The same message appears if the block was changed after it was made, for example by an app that reformatted it. Ask the sender to paste it again as plain text.',
    },
    {
      q: 'Does the block have to be on one line?',
      a: 'No. Line breaks and spaces added by email programs are ignored. Everything else in the block must arrive exactly as it was made.',
    },
    {
      q: 'Can it decrypt text from other encryption programs?',
      a: 'No. It reads only blocks made by the text encryption tool on this site, which start with a header it recognises. Data from PGP, OpenSSL or other tools is reported as not recognised.',
    },
    {
      q: 'Is the decrypted message stored anywhere?',
      a: 'No. Decryption happens in your browser, and the message and password are gone when you close or reload the page.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Decrypt with a password',
    intent: 'protect',
    relevance: 40,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'security/encrypt-text', values: { direction: 'decrypt' } },
});
