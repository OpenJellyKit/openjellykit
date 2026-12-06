import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/readme-generator', {
  // Controls.
  name: 'Project name',
  description: 'Description',
  descriptionHelp: 'A sentence or two on what the project does and who it is for. Markdown works.',
  features: 'Features',
  featuresHelp: 'One per line. Each becomes a bullet point.',
  install: 'Installation',
  installHelp: 'The commands to install it. Leave empty to drop the section.',
  usage: 'Usage',
  usageHelp: 'An example of using it. Leave empty to drop the section.',
  usageLanguage: 'Usage example language',
  plainText: 'Plain text',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  shell: 'Shell',
  go: 'Go',
  rust: 'Rust',
  java: 'Java',
  license: 'License',
  noLicense: 'No license section',
  author: 'Author or copyright holder',
  licenseBadge: 'License badge',
  npmBadge: 'npm version badge',
  npmBadgeHelp: 'Links to the npm package with the project name.',
  toc: 'Table of contents',
  contributing: 'Contributing section',
  previewTitle: 'Preview',
  previewLabel: 'Preview of the README',
  previewNote:
    'The preview shows the layout. Markdown you type appears as written here, and badges as their labels; GitHub, GitLab and npm format the text and load the badge images from shields.io.',
  markdown: 'Markdown',

  // Defaults and sample content.
  sampleName: 'tiny-cache',
  sampleDescription:
    'A small in-memory cache with time-based expiry for Node.js and the browser. No dependencies, under 2 KB.',
  sampleFeatures:
    'Expire entries after a fixed time or on demand\nLimit the number of entries, dropping the least recently used\nTyped API with TypeScript definitions included',
  sampleInstall: 'npm install tiny-cache',
  sampleUsage:
    "import { createCache } from 'tiny-cache';\n\nconst cache = createCache({ ttl: 60_000, max: 500 });\ncache.set('user:42', { name: 'Ada' });\ncache.get('user:42'); // { name: 'Ada' }",
  sampleAuthor: 'Ada Example',

  // README headings and sentences.
  headingContents: 'Table of contents',
  headingFeatures: 'Features',
  headingInstall: 'Installation',
  headingUsage: 'Usage',
  headingContributing: 'Contributing',
  headingLicense: 'License',
  contributingText:
    'Contributions are welcome. Please open an issue to discuss a change before sending a pull request, and add tests for new behaviour.',
  licenseLine: (license: string) =>
    `Released under the ${license}. See [LICENSE](LICENSE) for the full text.`,
  licenseLineBy: (license: string, author: string) =>
    `Copyright © ${author}. Released under the ${license}. See [LICENSE](LICENSE) for the full text.`,
  licenseBadgeAlt: (license: string) => `License: ${license}`,
  npmBadgeAlt: 'npm version',
  untitled: 'Untitled project',

  // License names.
  mit: 'MIT License',
  apache: 'Apache License 2.0',
  gpl3: 'GNU General Public License v3.0',
  lgpl3: 'GNU Lesser General Public License v3.0',
  agpl3: 'GNU Affero General Public License v3.0',
  bsd2: 'BSD 2-Clause License',
  bsd3: 'BSD 3-Clause License',
  mpl2: 'Mozilla Public License 2.0',
  isc: 'ISC License',
  unlicense: 'Unlicense',
});
