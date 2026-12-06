import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'github-url-parser',
  category: 'code',
  title: 'GitHub URL Parser',
  description:
    'Split a GitHub link into owner, repository, branch and path, and get its raw, clone and archive download links.',
  intro:
    'Paste any GitHub link: a repository, a file or folder on a branch, a raw file, a commit, a release, a pull request, or an HTTPS or SSH clone address. The parser picks out the owner, repository, branch, tag or commit, and the file path, including a highlighted line range.\n\nFrom those parts it builds the links you usually go looking for: the raw file address, HTTPS and SSH clone addresses, the GitHub CLI command, and ZIP and tar.gz downloads of that branch or commit. It is pure text work, so nothing is looked up on GitHub and private repositories stay private.',
  keywords: [
    'github link',
    'raw github',
    'raw.githubusercontent',
    'git clone url',
    'ssh clone',
    'download repo zip',
    'repository',
    'branch',
    'blob url',
    'repo url',
  ],
  related: [
    'code/url-parser',
    'code/query-string-parser',
    'code/url-decoder',
    'code/utm-link-builder',
  ],
  howItWorks: [
    'The address is read as text. SSH forms such as git@github.com:owner/repo.git are recognised as well as web links.',
    'The words after the repository name (blob, tree, commit, releases, pull…) say what the link points to; the part after blob or tree is the branch, tag or commit.',
    'Raw, clone and archive links are built from those parts with GitHub’s usual address patterns. Nothing is requested from GitHub.',
  ],
  faq: [
    {
      q: 'Does it check that the repository or branch exists?',
      a: 'No. It never contacts GitHub, so it cannot know. The links it builds follow GitHub’s address patterns and work when the repository, branch and file exist and you have access.',
    },
    {
      q: 'Why might the branch and path be split in the wrong place?',
      a: 'Branch names may contain slashes, as in feature/login, and a GitHub link does not mark where the branch ends. The parser takes the first part after blob or tree as the branch; GitHub itself uses its list of branches to decide.',
    },
    {
      q: 'What does HEAD mean in the archive links?',
      a: 'When the link names no branch, HEAD stands for the repository’s default branch, so the download is whatever that branch holds.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Parse GitHub link',
    intent: 'inspect',
    relevance: 75,
    text: ['githubUrl'],
  },
  limits: { maxTextBytes: 16 * 1024 },
});
