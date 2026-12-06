import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/scrollbar-styler', {
  selector: 'Selector',
  selectorPlaceholder: '.scroll-area, html',
  selectorHelp: 'Where the scrollbar applies. Use html for the whole page.',
  thumb: 'Thumb',
  thumbHover: 'Thumb on hover',
  thumbHoverHelp: 'WebKit rules only: the standard properties have no hover state.',
  track: 'Track',
  width: 'Standard width',
  widthAuto: 'Auto',
  widthThin: 'Thin',
  widthHelp: 'The standard property offers only these two widths, chosen by the browser.',
  size: 'WebKit width',
  radius: 'Thumb radius',
  inset: 'Thumb inset',
  insetHelp: 'Space between the thumb and the edge of the track, in WebKit rules.',
  px: 'px',
  strategy: 'Rules for Chromium',
  strategyBoth: 'Standard',
  strategySplit: 'WebKit',
  strategyHelp:
    'Chromium reads both kinds and, when the standard properties are set, ignores the WebKit ones. WebKit wraps the standard rules so that only browsers without the WebKit pseudo-elements, such as Firefox, use them.',
  emptySelector: 'Enter a selector, such as .scroll-area or html.',
  longSelector: (max: number) => `That selector is too long. Keep it under ${max} characters.`,
  badSelector:
    'That is not a selector this tool can use. Leave out braces, semicolons, @ rules, backslashes, comments and unbalanced brackets or quotes.',
  previewLabel: 'Scrollable preview',
  previewHeading: 'Scroll this box',
  previewBody:
    'This box scrolls both ways so you can judge the thumb, the track and the corner where the two scrollbars meet. Hover over the thumb to see its hover color in browsers that read the WebKit rules. In Firefox, the standard colors and width apply instead.',
  previewWide:
    'A long line that does not wrap, so the box also scrolls sideways and the horizontal scrollbar appears beneath it. →',
  previewMore:
    'Scrollbars are part of the interface. Keep the thumb easy to see against the track, and do not make it so thin that it is hard to grab with a pointer.',
  css: 'CSS',
  contrast: (ratio: string) =>
    `The thumb and track contrast is ${ratio} : 1. WCAG asks for at least 3 : 1 between interface parts and what is next to them.`,
  contrastOk: (ratio: string) => `The thumb and track contrast is ${ratio} : 1.`,
  safariNote:
    'Safari reads the WebKit rules. On phones and on Macs set to show scrollbars only while scrolling, the system draws its own overlay scrollbar and ignores most styling.',
});
