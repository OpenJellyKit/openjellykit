import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-keyframes-generator',
  category: 'design',
  title: 'CSS Keyframes Generator',
  description:
    'Build a CSS @keyframes animation on a timeline of movement, scale, rotation, opacity and color, then copy the finished code.',
  intro:
    'Design a CSS animation by placing keyframes on a timeline and setting what the element looks like at each one: where it sits, how large it is, how far it is turned, how visible it is and what color it has. Set the duration, easing, delay, repeat count, direction and fill mode, and a box plays the result as you edit.\n\nThe output is a complete @keyframes block plus a class with the animation shorthand, ready to paste into a stylesheet. Everything you set is kept in the page address, so a link reopens the same animation.',
  keywords: [
    'css animation',
    'keyframe animation',
    'animation builder',
    'fade in',
    'slide in',
    'transform animation',
    'animation timeline',
  ],
  related: [
    'design/cubic-bezier-editor',
    'design/css-loader-generator',
    'design/css-button-generator',
    'design/flexbox-playground',
  ],
  howItWorks: [
    'Each keyframe holds a position on the timeline from 0% to 100% and the values the element has there. Add a keyframe and it lands in the widest gap, with values halfway between its neighbours.',
    'Every keyframe lists the same transform functions in the same order, so the browser moves each of them smoothly instead of falling back to matrix interpolation, which can lose rotations past half a turn.',
    'The preview uses the browser’s animation engine with the easing applied between each pair of keyframes, the way CSS applies animation-timing-function.',
    'If your device asks for reduced motion, the preview waits for you to press Play.',
  ],
  faq: [
    {
      q: 'Which properties can I animate?',
      a: 'Position (translate), rotation, scale, opacity and background color. Turn each group on or off; a group that is off is left out of every keyframe.',
    },
    {
      q: 'How many keyframes can I add?',
      a: 'Up to 12, at whole percentages. Two keyframes cannot share a position, so moving one onto another places it on the nearest free percentage.',
    },
    {
      q: 'Can I use my own easing curve?',
      a: 'Yes. Choose Custom and type a cubic-bezier() with x values from 0 to 1. The cubic bezier editor on this site helps you shape one by dragging.',
    },
    {
      q: 'Does the animation need JavaScript on my site?',
      a: 'No. The copied code is plain CSS. The tool uses the browser’s animation API only to play the preview here.',
    },
  ],
});
