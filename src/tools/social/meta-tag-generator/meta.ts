import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'meta-tag-generator',
  category: 'social',
  title: 'Meta Tag Generator',
  description:
    'Fill in a short form and get the title, description, Open Graph and Twitter card tags for a page, escaped and ready to paste.',
  intro:
    'Write the tags that decide how a page appears in search results and in link cards on social networks and chat apps. Enter the title, description, page address and share image, choose the card size and the search engine directives, and the HTML updates as you type.\n\nEvery value is escaped, so quotes, ampersands and angle brackets cannot break the markup. Addresses are checked to be complete http or https links, and the tool points out a title or description that is likely to be cut off, a large card without an image, and an image with no description.',
  keywords: [
    'open graph tags',
    'og tags',
    'twitter card',
    'seo tags',
    'html head',
    'meta description',
    'canonical link',
    'share preview',
    'link card',
    'robots meta',
  ],
  related: [
    'social/open-graph-preview',
    'social/serp-snippet-preview',
    'social/schema-markup-generator',
    'social/open-graph-image-maker',
    'social/robots-txt-generator',
    'code/html-entity-encoder',
  ],
  howItWorks: [
    'The title and description are written once as standard tags and again as og:title and og:description, which most link cards read. Line breaks and repeated spaces are collapsed, because tags hold a single line.',
    'Card networks fall back to the Open Graph tags when twitter:title, twitter:description and twitter:image are missing, so those are written only if you ask for them. twitter:card is always written, as it sets the card size.',
    'Lengths are counted in characters as people see them, so an emoji or an accented letter counts once. The 60 and 160 character guides are rules of thumb: search engines cut by pixel width, not by count.',
  ],
  faq: [
    {
      q: 'Where do I paste the tags?',
      a: 'Inside the head element of the page, before the closing </head>. If your site builder or CMS already writes a title or description, replace those rather than adding a second copy.',
    },
    {
      q: 'Why must addresses start with https://?',
      a: 'Link cards are built by a crawler that fetches your page on its own, with no idea where a relative path such as /images/card.jpg starts from. A full address is the only kind every network reads.',
    },
    {
      q: 'Will a search engine always show my title and description?',
      a: 'No. They are suggestions. Search engines may rewrite either one to match the search, and link cards may be cached for days after you change them.',
    },
    {
      q: 'Is anything I type sent anywhere?',
      a: 'No. The tags are written in your browser. The form is kept in the page address so you can bookmark or share it, so avoid typing anything private into it.',
    },
  ],
  produces: { kinds: ['text/html'] },
});
