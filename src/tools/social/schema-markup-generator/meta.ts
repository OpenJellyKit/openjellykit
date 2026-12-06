import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'schema-markup-generator',
  category: 'social',
  title: 'Schema Markup Generator',
  description:
    'Fill in a form and get JSON-LD structured data for an article, product, FAQ page, local business, event or recipe.',
  intro:
    'Structured data tells search engines what a page is about in a form they can read without guessing: the price and stock of a product, the date and venue of an event, the cooking time of a recipe. This tool writes it as JSON-LD, the format search engines recommend, from a form that shows only the fields that matter for the type you pick.\n\nDates, prices, currency and country codes, ratings and opening hours are checked as you type, and empty fields are left out rather than written as blanks. The result comes wrapped in a script tag ready for the page, or as plain JSON, and any closing tag inside your text is neutralised so it cannot break the page.',
  keywords: [
    'json-ld',
    'structured data',
    'rich results',
    'rich snippets',
    'schema.org',
    'faq schema',
    'product schema',
    'recipe schema',
    'local business schema',
    'event schema',
    'article schema',
  ],
  related: [
    'social/meta-tag-generator',
    'social/serp-snippet-preview',
    'social/sitemap-xml-generator',
    'code/json-formatter',
    'social/open-graph-preview',
  ],
  howItWorks: [
    'Each type uses the schema.org vocabulary: Product with Offer and AggregateRating, FAQPage with Question and Answer, LocalBusiness with PostalAddress and opening hours, Event with Place or VirtualLocation, and Recipe with HowToStep instructions.',
    'FAQ entries are read from lines starting with Q: and A:; a line with neither continues the question or answer above it. Recipe times in minutes become ISO 8601 durations such as PT1H15M.',
    'Inside a script tag every < is written as \\u003c. JSON reads it as the same character, so the data is unchanged, but text such as </script> in a description can no longer end the element.',
  ],
  faq: [
    {
      q: 'Will this guarantee rich results in search?',
      a: 'No. Valid markup makes a page eligible; search engines decide whether to show a rich result. They also require the markup to describe what visitors can see on the page.',
    },
    {
      q: 'Why does a product need a price or a rating?',
      a: 'Search engines show product results only when the markup includes an offer, a rating or a review. The tool warns you when none is present.',
    },
    {
      q: 'Can I add more properties than the form offers?',
      a: 'Yes. Untick the script tag option to get plain JSON, add what you need, and wrap it yourself. The form covers the properties most pages use.',
    },
    {
      q: 'Is anything I enter sent to a server?',
      a: 'No. The markup is written in your browser. The form is kept in the page address so you can bookmark it, so do not type private details into it.',
    },
  ],
  produces: { kinds: ['text/html', 'application/json'] },
});
