import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'path-case',
  category: 'text',
  title: 'Path Case Converter',
  description:
    'Write names as path/case, lowercase words joined by slashes, for routes, folder layouts and namespaced keys.',
  intro:
    'Web routes, folder structures, storage keys and topic names are often written as words separated by slashes. Paste "Account Billing History" or accountBillingHistory and get account/billing/history.\n\nEvery line is converted on its own, so a list of screens or components becomes a list of paths. Only the slashes between words are added: nothing is put at the start or end, and no folder on your computer is read or created.',
  keywords: [
    'slash case',
    'slash separated',
    'url path',
    'route name',
    'folder path',
    'namespace',
    'camel to path',
    'forward slash',
  ],
  faq: [
    {
      q: 'Can I get backslashes for Windows paths?',
      a: 'Not directly: this page joins words with forward slashes only. Convert here, then swap the slashes for backslashes with the find and replace tool. For dots, as config and translation keys use, pick dot.case under Convert to.',
    },
    {
      q: 'Does it keep the slashes already in my text?',
      a: 'Existing slashes, dots, hyphens and underscores are all treated as word breaks, so "src/UserProfile" becomes src/user/profile. Runs of breaks collapse to a single slash.',
    },
    {
      q: 'Is the result safe to use in a URL?',
      a: 'Only if the words are plain letters and digits. Accented and non-Latin letters are kept; for a web address the slug generator, which turns them into plain letters, is the safer choice.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to path/case',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'path' } },
});
