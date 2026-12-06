import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'readme-generator',
  category: 'code',
  title: 'README.md Generator with Live Preview',
  description:
    'Fill in a short form and get a well-structured README.md with install steps, usage example, badges and license, previewed as you type.',
  intro:
    'A good README answers the same questions every time: what is this, how do I install it, how do I use it, and under what license. Fill in the form and this tool writes those sections in clean Markdown, with a live preview of its layout.\n\nAdd a feature list, choose the language of your usage example for syntax highlighting, pick a license, and turn on a table of contents or license and npm badges if you want them. Copy the result or download it as README.md, then edit it like any other file.',
  keywords: [
    'readme.md',
    'readme template',
    'markdown readme',
    'github readme',
    'project documentation',
    'readme maker',
    'npm readme',
    'open source readme',
  ],
  related: [
    'code/license-generator',
    'code/gitignore-generator',
    'text/markdown-editor',
    'text/markdown-table-generator',
    'text/markdown-toc-generator',
    'code/conventional-commit-builder',
  ],
  howItWorks: [
    'Each filled-in field becomes a section; an empty one is left out. Feature lines become bullet points, and install and usage go in fenced code blocks.',
    'Code blocks get a fence longer than any run of backticks in your code, so an example that itself contains Markdown fences cannot break the file.',
    'The table of contents links to each heading with the anchor GitHub generates for it.',
    'The preview is drawn on this page from the same sections as the file. Badges appear as their labels and Markdown you type appears as written, so nothing is fetched from another site while you work.',
  ],
  faq: [
    {
      q: 'Does this create the LICENSE file too?',
      a: 'No. The README names the license and links to a LICENSE file, which you add separately with the full license text. GitHub can create it when you add a file called LICENSE.',
    },
    {
      q: 'Where do the badges come from?',
      a: 'They are image links to shields.io, a free badge service. They load when someone views the README on GitHub, GitLab or npm. The npm badge only shows a version once the package is published under that name.',
    },
    {
      q: 'Can I use Markdown in the fields?',
      a: 'Yes. The description is copied as written, so links, bold text and inline code work. Feature lines can use inline Markdown too.',
    },
    {
      q: 'Is what I type saved?',
      a: 'No. Everything stays on this page and is gone when you close it, so copy or download the README before you leave.',
    },
  ],
});
