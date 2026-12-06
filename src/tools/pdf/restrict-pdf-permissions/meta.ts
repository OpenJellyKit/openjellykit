import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'restrict-pdf-permissions',
  category: 'pdf',
  title: 'Restrict PDF Permissions',
  description:
    'Ask PDF readers to block printing, copying or editing while anyone can still open the file, with an owner password to lift it.',
  intro:
    'Sometimes a document should be easy to read but not to reuse: a handout, a draft for comment, a price list. This tool keeps the PDF openable by anyone and sets flags that ask readers to refuse printing (or allow only low-resolution prints), copying text and images, and changes from comments up to editing pages. An owner password you choose lifts them.\n\nBe clear about what this is. The flags are a request that most readers honour, not encryption that keeps anyone out: software that chooses to ignore them can, and this site’s own Unlock PDF clears them. They deter casual copying and printing. For privacy, add an open password instead.',
  keywords: [
    'prevent printing',
    'disable copy',
    'no copy pdf',
    'read only pdf',
    'block editing',
    'owner password',
    'protect without password',
    'copy protection',
  ],
  faq: [
    {
      q: 'Can someone get around the restrictions?',
      a: 'Yes. The file has to open for anyone, so the key is in it, and a program that ignores the flags can print or copy freely. Most readers respect them, which is what makes them useful against casual reuse, but they are not security.',
    },
    {
      q: 'Can screen readers still read the document?',
      a: 'Yes. Text extraction for accessibility is always allowed in AES-256 files, as PDF 2.0 requires, so blocking copying does not lock out people who use assistive technology.',
    },
    {
      q: 'What does each level of changes allow?',
      a: '“Filling in forms and signing” allows only that. “Comments” adds annotations. “Inserting, deleting and rotating pages” allows only page assembly. “Any change” allows all, and “None” blocks every change.',
    },
    {
      q: 'Why do I need an owner password?',
      a: 'It is what lets you, or someone you trust, lift the restrictions in a reader such as Acrobat. Keep it safe; it cannot be recovered.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Restrict printing and copying',
    intent: 'protect',
    relevance: 25,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: {
    of: 'pdf/protect-pdf',
    values: { mode: 'restrict', printing: 'none', changing: 'none', copying: false },
  },
});
