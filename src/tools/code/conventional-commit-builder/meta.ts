import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'conventional-commit-builder',
  category: 'code',
  title: 'Conventional Commit Builder',
  description:
    'Fill in type, scope, description, body and footers to get a commit message that follows the Conventional Commits format.',
  intro:
    'Pick a type, add an optional scope and a short description, and the message is written for you in the shape that changelog generators and release tools expect. Add a body to explain why, mark a breaking change, and list footers such as Refs or Reviewed-by.\n\nThe result shows the release impact the commit implies (major, minor, patch or none), a ready-to-paste git commit command, and gentle suggestions such as keeping the header to 72 characters. Nothing you type leaves this page or is kept in the address bar.',
  keywords: [
    'commit message',
    'semantic commit',
    'git commit',
    'changelog',
    'commitlint',
    'breaking change',
    'semantic release',
    'feat fix',
  ],
  related: [
    'code/git-branch-name-generator',
    'code/git-command-reference',
    'code/semver-calculator',
    'code/gitignore-generator',
  ],
  howItWorks: [
    'The header is type, then the scope in brackets if you gave one, then ! for a breaking change, then a colon and your description.',
    'The body and footers follow, each after a blank line. Body lines are wrapped at 72 characters unless you turn that off; indented lines and long links are left whole.',
    'Each footer line must read Token: value or Token #value. A token is one word with hyphens, or BREAKING CHANGE. An indented line continues the footer above it.',
    'The release impact follows the convention: a breaking change is major, feat is minor, fix is patch, and the other types do not trigger a release on their own.',
  ],
  faq: [
    {
      q: 'Is the ! enough to mark a breaking change?',
      a: 'Yes. The specification accepts either the ! in the header or a BREAKING CHANGE footer. This tool adds the ! whenever you tick Breaking change, and also writes the footer if you describe what breaks.',
    },
    {
      q: 'Why does it suggest a lowercase description without a full stop?',
      a: 'The specification does not require it, but most projects and commit linters expect a short imperative phrase such as “add retry to uploads”. The suggestions never stop you from copying the message.',
    },
    {
      q: 'Can I use my own types, such as wip or release?',
      a: 'The list holds the types most tools recognise. The specification allows others, so you can edit the type in the copied message, but changelog tools may ignore commits whose type they do not know.',
    },
    {
      q: 'Is the command safe to paste into any shell?',
      a: 'It is quoted for POSIX shells such as bash and zsh, so quotes and dollar signs in your text stay as written. In Windows Command Prompt or PowerShell, copy the message instead and use git commit without -m.',
    },
  ],
  limits: { maxTextBytes: 64 * 1024 },
});
