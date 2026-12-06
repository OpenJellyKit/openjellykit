import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'small-caps-generator',
  category: 'social',
  title: 'Small Caps Generator',
  description:
    'Change lowercase letters into Unicode small capitals for a refined look, with tiny superscript text as well.',
  intro:
    'Small capitals are capital shapes drawn at the height of lowercase letters, a classic touch for names, headings and quotes. Type here and every lowercase letter becomes its small capital, while capitals you typed stay full size, as in real small-caps typography.\n\nUnicode has no small capital X, and its small capital Q is so recent that most fonts cannot draw it, so q and x stay lowercase, and the tool names any letters it had to leave. A second style writes tiny superscript letters and digits; its q stays as typed for the same reason.',
  keywords: [
    'smallcaps',
    'small capitals',
    'tiny text',
    'superscript letters',
    'mini font',
    'small letters copy paste',
    'subtle text',
    'tiny caps',
  ],
  faq: [
    {
      q: 'Which letters have no small capital?',
      a: 'X has none in Unicode. Q has one, added in 2018, but most fonts still cannot show it, so the tool leaves both as lowercase q and x. Every other letter of the English alphabet is converted.',
    },
    {
      q: 'What happens to capitals and digits?',
      a: 'Capitals stay full size so that names keep their initial letter, and digits stay as typed. In the tiny style, digits become superscripts too.',
    },
    {
      q: 'Why do small caps look uneven in some apps?',
      a: 'The small capitals come from phonetic alphabets and were added at different times, so a font may draw them in slightly different weights or heights.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'small' } },
});
