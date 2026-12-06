import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'serp-snippet-preview',
  category: 'social',
  title: 'SERP Snippet Preview',
  description:
    'See how a page title and meta description may look in a search result, with pixel widths and a warning where either is likely to be cut.',
  intro:
    'Search results cut titles and descriptions by how wide they are on screen, not by how many characters they hold: a title full of capital Ws runs out of room long before one of lower-case Is. This tool measures your title and description in pixels, using the same text measurement the browser uses to draw them, and shows a plain search-result layout with the cut where it is likely to fall.\n\nThe width limits start at commonly used estimates of 600 pixels for a title and 920 for a description, and you can change both. The preview is generic and does not copy the look of any particular search engine.',
  keywords: [
    'google preview',
    'search result preview',
    'title length',
    'meta description length',
    'pixel width',
    'seo title checker',
    'truncation',
    'search snippet',
  ],
  related: [
    'social/meta-tag-generator',
    'social/open-graph-preview',
    'social/headline-analyzer',
    'social/keyword-density-checker',
    'social/social-character-counter',
  ],
  howItWorks: [
    'The title is measured at 20 px and the description at 14 px in Arial, falling back to Helvetica or the device’s sans-serif font, with the canvas measureText method every browser provides.',
    'When a text is wider than its limit, the tool finds the longest start that fits with " ..." after it, then backs off to the previous space if one is close, so words are not cut in half. It counts emoji and accented letters as single characters.',
    'Line breaks and repeated spaces are collapsed first, because a result shows each text as a single run of words.',
  ],
  faq: [
    {
      q: 'Why do the widths differ slightly between my phone and my laptop?',
      a: 'Each device measures with the fonts it has. Arial is on most computers; where it is missing, a similar font is used, and its letters are a little wider or narrower.',
    },
    {
      q: 'Is staying under the limit a guarantee?',
      a: 'No. Search engines change their layouts, show results differently on phones, and sometimes rewrite a title or description entirely. The limits are rules of thumb that keep most snippets whole.',
    },
    {
      q: 'Can I change the width limits?',
      a: 'Yes. Set any limit from 200 to 1,200 pixels for the title and 200 to 2,000 for the description. Your figures stay in the page address, so a bookmark keeps them.',
    },
    {
      q: 'Is my text sent anywhere?',
      a: 'No. Everything is measured in your browser. The form is kept in the page address so you can share the preview, so do not type anything private into it.',
    },
  ],
});
