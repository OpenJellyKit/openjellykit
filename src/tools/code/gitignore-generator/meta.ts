import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gitignore-generator',
  category: 'code',
  title: '.gitignore Generator',
  description:
    'Combine ignore rules for your languages, frameworks, editors and operating systems into one clean, deduplicated .gitignore file.',
  intro:
    'Tick what your project uses (Node.js, Python, Unity, JetBrains IDEs, macOS and more) and get a single .gitignore with one headed section per choice. A pattern that appears in two templates is written once, and a section left with nothing new is dropped.\n\nAdd your own patterns at the end, then copy the result or download it as a file. The templates were written for this tool and cover the build output, caches, dependency folders and editor files each stack leaves behind.',
  keywords: [
    'gitignore',
    'git ignore',
    'ignore file',
    'ignore node_modules',
    'gitignore template',
    'ds_store',
    'untracked files',
  ],
  related: [
    'code/git-command-reference',
    'code/conventional-commit-builder',
    'code/git-branch-name-generator',
    'code/chmod-calculator',
  ],
  howItWorks: [
    'Sections are written in a fixed order (languages, frameworks and tools, editors, operating systems, then common files), whatever order you tick them in, so the same choice always gives the same file.',
    'Each pattern is kept the first time it appears and left out after that. A later copy of an identical line would change nothing in git’s rules.',
    'Patterns that start with ! re-include a file, and they stay after the line they relate to, as git needs.',
    'Your choice is kept in the page address, so a link reproduces the same file. Your own patterns are kept there too.',
  ],
  faq: [
    {
      q: 'I added .gitignore but git still tracks a file. Why?',
      a: 'Ignore rules only apply to files git is not tracking yet. Run git rm --cached on the file (or -r on a folder) and commit; it stays on your disk but leaves the repository.',
    },
    {
      q: 'Should editor files go in the project .gitignore?',
      a: 'Many teams prefer each person to ignore their own editor files in a global ignore file (git config core.excludesFile). Including them in the project is harmless and helps contributors who have not set that up.',
    },
    {
      q: 'Why is the lock file not ignored?',
      a: 'Lock files such as package-lock.json, Cargo.lock and poetry.lock record exact dependency versions and should usually be committed, so none of the templates ignore them.',
    },
    {
      q: 'Is anything sent anywhere?',
      a: 'No. The templates are part of the page and the file is assembled in your browser.',
    },
  ],
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 64 * 1024 },
});
