import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/schema-markup-generator', {
  formTitle: 'Details',
  resultTitle: 'JSON-LD',
  type: 'Type',
  article: 'Article',
  product: 'Product',
  faq: 'FAQ page',
  localBusiness: 'Local business',
  event: 'Event',
  recipe: 'Recipe',

  name: 'Name or headline',
  nameDefault: 'Stoneware Mug, Sea Glaze',
  description: 'Description',
  descriptionDefault: 'A 350 ml wheel-thrown stoneware mug, dipped by hand in a blue-green glaze.',
  url: 'Page address',
  image: 'Image address',
  addressHelp: 'A full address starting with https://.',

  articleType: 'Kind of article',
  articlePlain: 'Article',
  newsArticle: 'News article',
  blogPosting: 'Blog post',
  authorName: 'Author',
  publisherName: 'Publisher',
  datePublished: 'Published',
  dateModified: 'Last updated',
  dateHelp: 'YYYY-MM-DD, or with a time such as 2026-12-01T19:30+01:00.',

  brand: 'Brand',
  brandDefault: 'Clay & Kiln Studio',
  hoursPlaceholder: 'Mo-Fr 09:00-17:30',
  yieldPlaceholder: '4 servings',
  sku: 'SKU',
  price: 'Price',
  priceHelp: 'Digits with a dot for decimals, such as 24.50.',
  currency: 'Currency',
  currencyHelp: 'Three-letter code, such as USD, EUR or GBP.',
  availability: 'Availability',
  inStock: 'In stock',
  outOfStock: 'Out of stock',
  preOrder: 'Pre-order',
  ratingValue: 'Average rating',
  ratingHelp: 'Out of 5. Leave empty if there are no reviews.',
  reviewCount: 'Number of reviews',

  faqText: 'Questions and answers',
  faqHelp:
    'Start each question with Q: and each answer with A:. Longer answers may run over several lines.',
  faqDefault:
    'Q: Are the mugs dishwasher safe?\nA: Yes. The glaze is fired at 1,240 °C and stands up to everyday dishwasher use.\nQ: How long does an order take?\nA: Each mug is made to order, so allow about two weeks before it ships.',

  businessType: 'Kind of business',
  businessPlain: 'Local business',
  store: 'Store',
  restaurant: 'Restaurant',
  cafe: 'Café or coffee shop',
  professionalService: 'Professional service',
  telephone: 'Telephone',
  street: 'Street address',
  locality: 'Town or city',
  region: 'Region or state',
  postalCode: 'Postal code',
  country: 'Country',
  countryHelp: 'Two-letter code, such as US, GB or DE.',
  priceRange: 'Price range',
  openingHours: 'Opening hours',
  openingHoursHelp: 'One period per line, such as Mo-Fr 09:00-17:30 or Sa 10:00-14:00.',

  startDate: 'Starts',
  endDate: 'Ends',
  attendance: 'Attendance',
  inPerson: 'In person',
  online: 'Online',
  mixed: 'Both',
  locationName: 'Venue',
  organizerName: 'Organizer',

  prepMinutes: 'Preparation time (minutes)',
  cookMinutes: 'Cooking time (minutes)',
  recipeYield: 'Yield',
  recipeCategory: 'Course',
  recipeCuisine: 'Cuisine',
  ingredients: 'Ingredients',
  ingredientsHelp: 'One per line.',
  instructions: 'Steps',
  instructionsHelp: 'One step per line.',

  wrap: 'Wrap in a script tag',
  download: 'Download',

  noName: 'Enter a name or headline.',
  badUrl: (label: string) => `${label} must be a full address starting with http:// or https://.`,
  badDate: (label: string, text: string) =>
    `${label}: "${text}" is not a date. Write it as YYYY-MM-DD, or with a time such as 2026-12-01T19:30+01:00.`,
  endBeforeStart: 'The event ends before it starts.',
  badPrice: (text: string) =>
    `"${text}" is not a price. Use digits with a dot for decimals, such as 24.50, and no currency sign.`,
  badCurrency: (text: string) =>
    `"${text}" is not a currency code. Use three capital letters, such as EUR.`,
  noCurrency: 'Enter the currency of the price.',
  badRating: (text: string) => `"${text}" is not a rating between 1 and 5.`,
  badCount: (text: string) => `"${text}" is not a whole number of reviews.`,
  ratingNeedsCount: 'Enter both the average rating and the number of reviews, or neither.',
  badCountry: (text: string) => `"${text}" is not a two-letter country code.`,
  badHours: (line: number, text: string) =>
    `Opening hours line ${line}: "${text}" is not in the form Mo-Fr 09:00-17:30.`,
  noFaq: 'Add at least one question, starting with Q:, and its answer, starting with A:.',
  faqNoAnswer: (question: string) =>
    `The question "${question}" has no answer. Add a line starting with A:.`,
  faqNoQuestion: (answer: string) =>
    `The answer "${answer}" has no question. Write the question after Q:.`,
  faqStray: (line: number) =>
    `FAQ line ${line} comes before any question. Start the first question with Q:.`,
  noStart: 'Enter the date the event starts.',

  ready: (type: string) => `${type} markup ready`,
  noOffer:
    'There is no price, rating or review count. Search engines show product results only when at least one of these is present.',
  noImageRecipe: 'Recipes need an image to appear as rich results.',
  noAddress: 'Add at least the street and town so search engines can place the business.',
  noLocation: 'An in-person event needs a venue or an address to appear in event results.',
  testIt:
    'Check the result with a structured data testing tool before publishing. Markup must describe what is visible on the page.',
});
