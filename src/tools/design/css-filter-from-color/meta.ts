import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-filter-from-color',
  category: 'design',
  title: 'CSS Filter From Color',
  description:
    'Find a CSS filter chain that turns a black icon or SVG into any target color, with a score for how close it gets.',
  intro:
    'When an icon arrives as an image you cannot restyle, such as an SVG in an img tag or a PNG, CSS filters are the only way to change its color. Pick the color you want and this tool searches for a chain of invert, sepia, saturate, hue-rotate, brightness and contrast that turns black into it.\n\nIt shows the predicted result beside your target, a black square with the filter applied as your browser draws it, and an accuracy score, so you can see how good the match is before using it. Another attempt number starts the search afresh when you want a different chain.',
  keywords: [
    'recolor svg',
    'change icon color',
    'hex to filter',
    'color to filter',
    'filter generator',
    'tint image css',
    'hue-rotate',
    'icon color css',
  ],
  related: [
    'design/color-converter',
    'design/color-mixer',
    'design/svg-optimizer',
    'design/contrast-checker',
    'design/svg-to-react-component',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each filter function is a fixed formula from the Filter Effects specification: a color matrix or a straight-line change to each channel, clamped after every step. The tool runs the same formulas on a black pixel.',
    'A downhill simplex search tunes the six amounts to bring the result as close to the target as possible, starting from several repeatable random points and keeping the best.',
    'Closeness is the distance between the two colors in OKLab, a space built so that equal distances look equally different. Accuracy is 100 minus that distance times 100.',
    'The amounts are rounded to the precision written in the CSS, and the score is for the rounded chain, so it is what you will get.',
  ],
  faq: [
    {
      q: 'Why does my icon come out the wrong color?',
      a: 'The chain is worked out for black pixels. If the icon is another color, turn on Icon is not black, which adds brightness(0) at the start to make every pixel black first.',
    },
    {
      q: 'How accurate is it?',
      a: 'For nearly every color the predicted difference is well under 1, which nobody can see. Browsers may round intermediate results slightly differently, so check the black square beside the target in your own browser.',
    },
    {
      q: 'Should I use this instead of changing the SVG fill?',
      a: 'Only when you cannot change the fill. An inline SVG with fill="currentColor", or a CSS mask, gives exact colors and is easier to maintain. Filters are for images you cannot edit.',
    },
    {
      q: 'Does it keep transparency and antialiasing?',
      a: 'Yes. Filters change color only, so transparent areas stay transparent and soft edges stay soft. Grays inside the icon, however, become other colors, so it suits single-color icons best.',
    },
  ],
});
