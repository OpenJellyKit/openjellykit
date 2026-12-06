import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bubble-text-generator',
  category: 'social',
  title: 'Bubble Text Generator',
  description:
    'Put every letter and digit in a circle or a square, outlined or filled, using Unicode bubble characters.',
  intro:
    'Bubble letters make a short word pop in a username, a game tag or a sign-off. Type here to see your text circled, in filled circles, in outlined squares, in filled squares and in brackets.\n\nUnicode only has capital letters for the filled circles and both kinds of squares, so lowercase letters are shown as capitals in those styles. Squares have no digits, so numbers stay as typed there. The filled squares may appear as colourful emoji on some phones, because a few of them, such as A, B, O and P, double as emoji.',
  keywords: [
    'circle letters',
    'circled text',
    'square letters',
    'boxed text',
    'enclosed alphanumerics',
    'bubble font',
    'letters in circles',
    'block letters',
  ],
  faq: [
    {
      q: 'Why did my small letters become capitals?',
      a: 'Unicode has circled small letters, but filled circles and squares exist only as capitals. Those styles use the capital for every letter.',
    },
    {
      q: 'Why do some filled squares look like emoji?',
      a: 'The filled squared A, B, O and P are also emoji (blood types and parking), so phones may draw them in colour while the other letters stay plain. That is the device, not the text.',
    },
    {
      q: 'Which digits can be circled?',
      a: 'All ten, in both outlined and filled circles. The bracketed style has 1 to 9 and leaves 0 as typed; squares have no digits.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'bubble' } },
});
