import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'change-pdf-password',
  category: 'pdf',
  title: 'Change PDF Password',
  description:
    'Replace the password of a protected PDF in one step: give the current one, choose a new one, and keep or change its restrictions.',
  intro:
    'When a password has been shared too widely, or a file goes to a new person, you want the same PDF under a different password. Give the current open or owner password, type the new one twice, and download a copy that the old password no longer opens.\n\nThe file’s printing, copying and editing restrictions are kept as they were unless you choose new ones. A PDF that only has restrictions can be given an open password here too. The new file is encrypted with AES-256 and checked before download: the new password must open it and, unless you chose it again, the old one must not.',
  keywords: [
    'new pdf password',
    'reset pdf password',
    'update password',
    're-encrypt pdf',
    'replace password',
    'rotate password',
    'aes-256',
  ],
  faq: [
    {
      q: 'Do I need the old password?',
      a: 'Yes, if the file needs a password to open: either its open password or its owner password. Without one of them the file cannot be decrypted, so nothing can be changed.',
    },
    {
      q: 'Does the old password stop working?',
      a: 'In the new copy, yes. Copies of the file made before still open with the old password, so delete or replace them if that matters.',
    },
    {
      q: 'What happens to the restrictions?',
      a: 'They are kept by default, and need an owner password of their own, which you set here. Switch off “Keep the current permissions” to choose printing, copying and change permissions anew.',
    },
    {
      q: 'Will an older file get stronger encryption?',
      a: 'Yes. Whatever the file used before, including the weak RC4 method, the new copy is encrypted with AES-256.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Change password',
    intent: 'protect',
    relevance: 40,
    boostWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/protect-pdf', values: { mode: 'change' } },
});
