import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'unlock-pdf',
  category: 'pdf',
  title: 'Unlock PDF',
  description:
    'Take the password off a PDF you can already open, or clear its print and copy restrictions, and save an unlocked copy.',
  intro:
    'Typing the same password every time you open your own statement, contract or scan gets old. Give this tool the PDF and its password, and it saves a copy that opens without one and has no restrictions left. Either the open password or the owner password works.\n\nIt does not guess or crack passwords: without the right one, an encrypted file stays closed. A PDF that opens without a password but blocks printing or copying is different, and is cleared without asking for anything, because the key to read it is already in the file.',
  keywords: [
    'remove pdf password',
    'decrypt pdf',
    'pdf password remover',
    'remove restrictions',
    'enable printing',
    'allow copying',
    'secured pdf',
    'open protected pdf',
  ],
  faq: [
    {
      q: 'Can it open a PDF if I have forgotten the password?',
      a: 'No. This tool removes a password you know; it does not try to guess or break one. Files encrypted with AES, as most are now, cannot be opened without the password by anyone.',
    },
    {
      q: 'Why can it clear restrictions without the owner password?',
      a: 'A PDF that opens without a password has to give every reader the key to decrypt it. Printing and copying limits are flags that well-behaved readers honour, not encryption, so a program that reads the file can write it out without them.',
    },
    {
      q: 'Is it allowed to remove the password?',
      a: 'From your own files, or files whose owner has given you the password to use them, yes. Removing protection from someone else’s document against their wishes may break the law or an agreement. You are responsible for how you use it.',
    },
    {
      q: 'What changes in the unlocked copy?',
      a: 'Only the encryption is removed: pages, text, images, links, bookmarks and form fields are kept. The file is written out again, so a digital signature in it will no longer verify.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Remove password',
    intent: 'protect',
    relevance: 50,
    boostWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/protect-pdf', values: { mode: 'unlock' } },
});
