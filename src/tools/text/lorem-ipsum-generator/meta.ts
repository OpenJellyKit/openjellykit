import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'lorem-ipsum-generator',
  category: 'text',
  title: 'Lorem Ipsum Generator',
  description:
    'Make placeholder paragraphs, sentences, words or list items as plain text, HTML or Markdown, with or without the classic opening.',
  intro:
    'Fill a layout, a mock-up or a test page with text that looks like prose but does not distract anyone into reading it. Choose paragraphs, sentences, an exact number of words or list items, and copy or download the result.\n\nThe text can open with the familiar "Lorem ipsum dolor sit amet" or start straight away with random pseudo-Latin. HTML output wraps paragraphs in <p> and items in a <ul>; Markdown output turns items into a bulleted list.',
  keywords: [
    'placeholder text',
    'dummy text',
    'filler text',
    'lipsum',
    'sample paragraphs',
    'mockup text',
  ],
  related: [
    'text/word-counter',
    'text/case-converter',
    'text/markdown-editor',
    'text/markdown-to-html',
    'text/text-analyzer',
  ],
  howItWorks: [
    'Words are drawn at random from a list of pseudo-Latin words, never the same word twice in a row. Sentences are 6 to 14 words long, longer ones with a comma, and paragraphs have 4 to 7 sentences.',
    'With the classic opening on, the first paragraph or sentence is "Lorem ipsum dolor sit amet, consectetur adipiscing elit." and word counts start with the familiar words in their usual order.',
    'A word count is exact: ask for 250 words and you get 250. Press "Generate again" for a fresh text with the same settings.',
  ],
  faq: [
    {
      q: 'Where does lorem ipsum come from?',
      a: 'It is a scrambled passage from Cicero\'s "De finibus bonorum et malorum", written in 45 BC and used by typesetters as filler for centuries. The words are Latin-like but do not mean anything as written.',
    },
    {
      q: 'How much can it make at once?',
      a: 'Up to 100 paragraphs, 1,000 sentences, 5,000 words or 500 list items. Ask for more and it tells you the limit for that kind of text.',
    },
    {
      q: 'Is the HTML safe to paste into a page?',
      a: 'Yes. The words contain only letters, spaces, commas and full stops, wrapped in <p>, <ul> and <li> tags, so there is nothing to escape.',
    },
  ],
  produces: { kinds: ['text/plain', 'text/html', 'text/markdown'] },
});
