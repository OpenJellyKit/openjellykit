import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'git-branch-name-generator',
  category: 'code',
  title: 'Git Branch Name Generator',
  description:
    'Turn a ticket ID and a short description into a clean, lowercase git branch name with a type prefix and a length cap.',
  intro:
    'Paste an issue key and the ticket title, pick a prefix such as feature/ or bugfix/, and get a branch name that is safe to type, sorts well and matches the conventions most teams use.\n\nAccents are folded to plain letters, punctuation becomes a single separator, and long titles are cut at a word boundary so the name stays under the length you set. The ticket ID is never cut. You also get the git commands to create the branch and publish it.',
  keywords: [
    'branch naming',
    'git branch',
    'slugify',
    'feature branch',
    'jira branch',
    'branch convention',
    'kebab case',
  ],
  related: [
    'code/conventional-commit-builder',
    'code/git-command-reference',
    'text/slug-generator',
    'code/gitignore-generator',
  ],
  howItWorks: [
    'The description is broken into words at anything that is not a letter or digit. Accented letters are folded (é becomes e, ß becomes ss), and every word is lowercased.',
    'The prefix, ticket ID and words are joined with the separator you choose. Turn on lowercase to make the ticket ID lowercase too.',
    'If the name is longer than the maximum, whole words are dropped from the end of the description until it fits. A single word that is too long on its own is cut.',
    'The result uses only letters, digits, hyphens, underscores and the prefix slash, so it always passes git check-ref-format.',
  ],
  faq: [
    {
      q: 'What happens to Cyrillic, Chinese or emoji in the title?',
      a: 'They are left out, and the tool says so. Git accepts them, but many terminals, CI systems and URLs handle them badly, so a branch name in plain Latin letters is the safer choice. Write the description in Latin letters if you need those words.',
    },
    {
      q: 'Why cap the length at all?',
      a: 'Long branch names get cut off in pull request lists, terminal prompts and CI dashboards, and some hosting services and file systems limit path length. Around 50 to 60 characters keeps names readable everywhere.',
    },
    {
      q: 'Does it remember what I typed?',
      a: 'The form is kept in the address so you can bookmark a setup or share a link to it. Nothing is sent anywhere or stored by the site.',
    },
  ],
  limits: { maxTextBytes: 16 * 1024 },
});
