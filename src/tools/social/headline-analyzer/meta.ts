import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'headline-analyzer',
  category: 'social',
  title: 'Headline Analyzer',
  description:
    'Score a headline out of 100 on length, word choice, readability and form, with a suggestion for each part that falls short.',
  intro:
    'Type a headline for an article, a video or a post and this tool scores it on the things editors check first: how many words and characters it has, whether it mixes everyday words with specific ones, whether it uses a word with some urgency or feeling, how easy its words are to read, and whether it promises something concrete with a number, a how-to or a question.\n\nPut several versions on separate lines to compare them side by side, best first. The score is a rule of thumb, not a prediction: it points out what to try, and you decide what fits your readers.',
  keywords: [
    'title analyzer',
    'headline score',
    'title checker',
    'blog title',
    'headline checker',
    'power words',
    'emotional words',
    'clickable titles',
    'copywriting',
  ],
  related: [
    'social/keyword-density-checker',
    'social/serp-snippet-preview',
    'social/email-subject-tester',
    'social/social-character-counter',
    'text/title-case',
    'text/text-analyzer',
  ],
  howItWorks: [
    'Length scores up to 20 points for words (six to twelve is best) and 20 for characters (40 to 60 for search results, 40 to 100 for social feeds).',
    'Word choice scores up to 30: 10 for a natural share of common words, 10 for a power word and 10 for an emotional word, from short lists written for this tool.',
    'Readability scores up to 15, from the average number of syllables per word; form scores up to 15 for a number, a how-to or question opening, and “you”.',
    'Capitals throughout cost 10 points and more than one exclamation mark costs 5. Everything is worked out in your browser.',
  ],
  faq: [
    {
      q: 'What score should I aim for?',
      a: 'Above 75 means the headline already does most of what the checks look for; 50 to 75 is usable with a tweak or two. Do not chase 100: a headline that is clear and true to the article beats one stuffed with power words.',
    },
    {
      q: 'Why does the character limit change with “Written for”?',
      a: 'Search engines usually cut a page title after about 60 characters, so a longer one loses its ending. Social feeds show more before they fold, so the ideal range there is wider.',
    },
    {
      q: 'Does it work for languages other than English?',
      a: 'Word and character counts work for any language. The word lists and the syllable count are English, so for other languages read the length checks and treat the rest with care.',
    },
    {
      q: 'Is my headline stored or sent anywhere?',
      a: 'No. The analysis runs entirely in this page, and nothing you type leaves your device.',
    },
  ],
  limits: { maxTextBytes: 64 * 1024 },
});
