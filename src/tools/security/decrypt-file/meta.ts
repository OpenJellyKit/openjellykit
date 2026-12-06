import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders security/encrypt-file with the direction set to
 * decrypt. It has no code of its own.
 */
export default defineTool({
  slug: 'decrypt-file',
  category: 'security',
  title: 'Decrypt a File',
  description:
    'Open a .enc file made by the file encryption tool: enter its password and get the original file back.',
  intro:
    'You have a file ending in .enc and its password. Add the file, type the password, and the original comes back under its original name, ready to save.\n\nEvery part of the file is verified before it is returned. If the password is wrong, or the .enc file was damaged or cut short on the way, you are told so instead of getting a broken file.',
  keywords: [
    'enc file',
    'open enc',
    'unlock file',
    'remove file password',
    'aes decrypt',
    'restore encrypted file',
  ],
  faq: [
    {
      q: 'Which files can it decrypt?',
      a: '.enc files made by this site’s file encryption tool, which start with a header it recognises. A block of text from the text encryption tool goes in the text decryption tool. Files encrypted by other programs, such as 7-Zip, VeraCrypt or OpenSSL, are not supported.',
    },
    {
      q: 'Why does it say the password is wrong?',
      a: 'Either the password differs in some detail (capital letters, a space, a look-alike character) or the file was changed after it was encrypted. Both look the same by design, so that a damaged file can never pass as genuine.',
    },
    {
      q: 'Does the original file name come back?',
      a: 'Yes. The name and type are stored inside the encrypted part, so they return with the content. If the stored name cannot be used, the .enc name without its extension is used instead.',
    },
    {
      q: 'Is anything sent to a server?',
      a: 'No. The file is read and decrypted by your browser. Files up to 2 GB are supported, held in memory until you save the result.',
    },
  ],
  accepts: {
    kinds: ['application/x-encrypted-file'],
    maxFiles: 1,
    action: 'Decrypt',
    intent: 'protect',
    relevance: 98,
    bestFor: ['application/x-encrypted-file'],
  },
  produces: { kinds: ['*'] },
  preset: { of: 'security/encrypt-file', values: { direction: 'decrypt' } },
});
