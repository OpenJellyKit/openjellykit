import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rich-text-to-markdown',
  category: 'text',
  title: 'Rich Text To Markdown',
  description:
    'Paste formatted text from Word, Google Docs or a web page and get clean Markdown with its headings, lists, links and tables.',
  intro:
    'Copy part of a Word document, a Google Doc, an e-mail or a web page, paste it into the box, and the formatting comes across as Markdown: headings, bold and italic, numbered and bulleted lists (nested ones too), links, pictures and tables.\n\nWord and Google Docs put a lot of private markup on the clipboard. It is tidied away first: bold set through a style becomes **bold**, the paragraphs Word uses for list items become a real list, and Google redirect links point straight at their target.',
  keywords: [
    'paste to markdown',
    'word to markdown',
    'google docs to markdown',
    'copy as markdown',
    'formatted text',
    'clipboard',
    'md',
  ],
  related: [
    'text/html-to-markdown',
    'text/docx-to-markdown',
    'text/markdown-editor',
    'text/markdown-preview',
    'text/markdown-to-html',
  ],
  howItWorks: [
    'When you paste, the tool reads the HTML version of what you copied from the clipboard, not just the plain text, and shows the plain text in the box so you can see what arrived.',
    'The HTML is read into an inert document: nothing in it runs or loads. Word and Google Docs markup is turned into plain headings, emphasis and lists, then DOMPurify removes scripts, forms and frames.',
    'The Turndown library writes the Markdown. With GitHub Flavored Markdown on, tables become pipe tables and struck-through text becomes ~~strikethrough~~.',
  ],
  faq: [
    {
      q: 'Why did my paste come out as plain paragraphs?',
      a: 'The clipboard held no formatting. That happens when you copy from a plain-text editor, or when a program puts only text on the clipboard. Copy from the document itself, in a desktop browser or the word processor, and paste again.',
    },
    {
      q: 'What happens to pictures?',
      a: 'A picture with a web address becomes a Markdown image pointing at it. A picture pasted from Word usually points to a temporary file on the computer it was copied from, which nobody else can open, so it is left out and the tool tells you. To get the pictures out of a Word file, open the .docx file in the DOCX to Markdown converter instead.',
    },
    {
      q: 'Does the pasted content go anywhere?',
      a: 'No. It is converted in your browser and kept only in this page. Nothing is shown as a web page either, so pictures and links in what you paste are never loaded.',
    },
    {
      q: 'Is there a limit to how much I can paste?',
      a: 'Up to 8 MB of formatted content at a time, measured as the HTML the clipboard holds, which is several times larger than the text you see. That covers documents of a hundred pages or more.',
    },
  ],
  limits: { maxTextBytes: 8 * 1024 * 1024 },
});
