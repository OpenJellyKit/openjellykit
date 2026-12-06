import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'svg-wave-generator',
  category: 'design',
  title: 'SVG Wave Generator',
  description:
    'Design layered wave dividers for the edge of a page section and copy them as SVG or CSS, or save them as PNG.',
  intro:
    'Wavy section dividers make a page feel less boxy. Set how many layers to stack, how tall the crests are and how many fit across, pick smooth curves, sharp peaks or flat steps, and choose a front and a back color: the layers in between are shaded from one to the other.\n\nThe result is a small hand-readable SVG file that stretches to any width, plus a ready CSS rule that puts it at the top or bottom of a section. The same variation number always gives the same waves, so a link to your settings brings back exactly what you made.',
  keywords: [
    'section divider',
    'wave divider',
    'shape divider',
    'curved separator',
    'wavy background',
    'svg separator',
    'layered waves',
    'hero bottom curve',
  ],
  related: [
    'design/svg-blob-generator',
    'design/css-pattern-generator',
    'design/css-gradient-generator',
    'design/svg-optimizer',
    'design/dashed-border-generator',
  ],
  howItWorks: [
    'Each layer follows a sine curve. Its crest height is the amplitude you set, and the layers sit one under another across the height.',
    'Smooth waves are drawn as cubic Bézier curves through points along the sine; peaks join the crests and troughs with straight lines; steps hold the wave height flat across short treads.',
    'The variation number seeds a repeatable random shift and height for every layer except the front one, so the stack looks hand-drawn but can be recreated exactly.',
    'The SVG uses preserveAspectRatio="none", so it stretches to fill whatever box you give it, which is how dividers are usually used.',
  ],
  faq: [
    {
      q: 'How do I put the wave at the bottom of a section?',
      a: 'Copy the CSS rule and add an element with the class wave-divider as the last child of the section, or paste the SVG markup there directly. Choose Top to get a wave that hangs down from the top edge instead.',
    },
    {
      q: 'Why does the wave look squashed on narrow screens?',
      a: 'The SVG is set to stretch to its box, so the crests get closer together as the box narrows. Lower the frequency or the height for small screens, or use a second wave in a media query.',
    },
    {
      q: 'Can I get a transparent background?',
      a: 'Yes. The background is transparent unless you turn on Fill the background, in both the SVG and the PNG download. The checkerboard in the preview shows the transparent parts.',
    },
    {
      q: 'What sizes can I make?',
      a: 'From 100 to 3840 pixels wide and 20 to 1200 pixels tall. The SVG scales without losing quality anyway; the size mostly matters for the PNG download and the proportions.',
    },
  ],
  produces: { kinds: ['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp'] },
});
