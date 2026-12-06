import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'protect-pdf',
  category: 'pdf',
  title: 'Protect PDF',
  description:
    'Lock a PDF with a password using AES-256, and optionally limit printing, copying and editing, without uploading it.',
  intro:
    'Add an open password to a PDF so that only people who know it can read the file. It is encrypted with AES-256, the strongest method PDF offers, which current versions of Acrobat, Preview, Chrome, Firefox and most other readers open.\n\nYou can also hold back printing, copying and changes with a separate owner password. The same page removes or changes a password you know, or sets restrictions without one. The file is read to say what protection it already has, and the new file is opened again and checked before it is offered for download.',
  keywords: [
    'password protect pdf',
    'encrypt pdf',
    'lock pdf',
    'secure pdf',
    'aes-256',
    'owner password',
    'pdf permissions',
    'add password',
  ],
  related: [
    'pdf/unlock-pdf',
    'pdf/change-pdf-password',
    'pdf/restrict-pdf-permissions',
    'security/password-generator',
    'security/encrypt-file',
    'pdf/remove-pdf-metadata',
    'pdf/compress-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is read in your browser by qpdf, an open-source PDF engine, to find out whether it already has a password or restrictions.',
    'The new file is encrypted with 256-bit AES. Passwords are put in the normalised form PDF readers use, so the same keystrokes open the file everywhere.',
    'Before you can download it, the new file is opened again: it must need the new password, accept both passwords and carry exactly the permissions you chose.',
    'Your passwords stay in this page’s memory for the run and are cleared once it succeeds. They are never sent, logged or stored.',
  ],
  faq: [
    {
      q: 'What if I forget the password?',
      a: 'Then the file cannot be opened. AES-256 has no back door: neither this site nor anyone else can recover the password or the content. Keep the password somewhere safe, or keep an unprotected copy.',
    },
    {
      q: 'What is the difference between the open password and the owner password?',
      a: 'The open password is needed to read the file. The owner password lifts the restrictions on printing, copying and changes. You need an owner password only if you set restrictions, and it must differ from the open password.',
    },
    {
      q: 'Do the restrictions stop someone copying the text?',
      a: 'They stop people using readers that respect them, which is most of them. They are a request, not a lock: anyone who can open the file can use software that ignores them. The open password is what keeps the content private.',
    },
    {
      q: 'Will it open in older PDF readers?',
      a: 'AES-256 as written here needs a reader from about 2010 or later (Acrobat X onward). Very old readers cannot open it. This tool does not write the older, weaker methods.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 200 MB. The engine works on the whole file in your browser’s memory, so very large files are slower, and a phone may run out of memory sooner.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Add a password',
    intent: 'protect',
    relevance: 65,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 60 * 1024 * 1024 },
});
