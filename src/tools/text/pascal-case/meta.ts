import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pascal-case',
  category: 'text',
  title: 'Pascal Case Converter',
  description:
    'Make PascalCase class, type and component names from plain phrases or identifiers written in other styles.',
  intro:
    'Class names in C# and Java, React components and TypeScript types are written in PascalCase: every word starts with a capital and nothing separates them. Paste "user profile card" or user_profile_card and get UserProfileCard.\n\nEvery line is treated as one name, so a list of entities becomes a list of type names in one go. Word breaks are found at spaces, punctuation, underscores, hyphens and existing changes from small to capital letters.',
  keywords: [
    'pascalcase',
    'upper camel case',
    'class name',
    'component name',
    'type name',
    'studly case',
    'csharp naming',
    'snake to pascal',
  ],
  faq: [
    {
      q: 'What is the difference from camelCase?',
      a: 'Only the first letter. PascalCase capitalises the first word as well (UserProfile), camelCase keeps it small (userProfile). Switch with the Convert to menu if you need the other one.',
    },
    {
      q: 'Why did "XMLParser" become XmlParser?',
      a: 'Each word is rebuilt as one capital followed by lowercase letters, and a run of capitals is read as one word. That gives the consistent form many style guides prefer; restore the acronym by hand if yours does not.',
    },
    {
      q: 'Are digits kept?',
      a: 'Yes. Digits are kept in place, so "version 2 api" becomes Version2Api. A name that starts with a digit is not valid in most languages, so check those lines.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to PascalCase',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'pascal' } },
});
