import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Readonly<Record<string, unknown>>;
const is =
  (...types: string[]) =>
  (values: Values) =>
    types.includes(String(values.type));

const dateField = (label: string, types: string[]) =>
  field.text(label, '', {
    mono: true,
    maxLength: 40,
    placeholder: '2026-12-01',
    help: s.dateHelp,
    when: is(...types),
  });

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  type: field.select(
    s.type,
    {
      article: s.article,
      product: s.product,
      faq: s.faq,
      localBusiness: s.localBusiness,
      event: s.event,
      recipe: s.recipe,
    },
    'product',
  ),
  name: field.text(s.name, s.nameDefault, { maxLength: 300, when: (v) => v.type !== 'faq' }),
  description: field.text(s.description, s.descriptionDefault, {
    multiline: true,
    maxLength: 5000,
    when: (v) => v.type !== 'faq',
  }),
  url: field.text(s.url, 'https://example.com/shop/sea-glaze-mug/', {
    mono: true,
    inputMode: 'url',
    maxLength: 2048,
    help: s.addressHelp,
  }),
  image: field.text(s.image, 'https://example.com/images/sea-glaze-mug.jpg', {
    mono: true,
    inputMode: 'url',
    maxLength: 2048,
    help: s.addressHelp,
    when: (v) => v.type !== 'faq',
  }),

  articleType: field.select(
    s.articleType,
    { Article: s.articlePlain, NewsArticle: s.newsArticle, BlogPosting: s.blogPosting },
    'Article',
    { when: is('article') },
  ),
  authorName: field.text(s.authorName, '', { maxLength: 200, when: is('article', 'recipe') }),
  publisherName: field.text(s.publisherName, '', { maxLength: 200, when: is('article') }),
  datePublished: dateField(s.datePublished, ['article', 'recipe']),
  dateModified: dateField(s.dateModified, ['article']),

  brand: field.text(s.brand, s.brandDefault, { maxLength: 200, when: is('product') }),
  sku: field.text(s.sku, 'MUG-SEA-350', { mono: true, maxLength: 100, when: is('product') }),
  price: field.text(s.price, '32.00', {
    mono: true,
    inputMode: 'decimal',
    maxLength: 20,
    help: s.priceHelp,
    when: is('product', 'event'),
  }),
  currency: field.text(s.currency, 'USD', {
    mono: true,
    maxLength: 3,
    help: s.currencyHelp,
    when: is('product', 'event'),
  }),
  availability: field.segmented(
    s.availability,
    { InStock: s.inStock, OutOfStock: s.outOfStock, PreOrder: s.preOrder },
    'InStock',
    { when: is('product', 'event') },
  ),
  ratingValue: field.text(s.ratingValue, '', {
    mono: true,
    inputMode: 'decimal',
    maxLength: 10,
    help: s.ratingHelp,
    when: is('product', 'recipe', 'localBusiness'),
  }),
  reviewCount: field.text(s.reviewCount, '', {
    mono: true,
    inputMode: 'numeric',
    maxLength: 12,
    when: is('product', 'recipe', 'localBusiness'),
  }),

  faqText: field.text(s.faqText, s.faqDefault, {
    multiline: true,
    maxLength: 50_000,
    help: s.faqHelp,
    when: is('faq'),
  }),

  businessType: field.select(
    s.businessType,
    {
      LocalBusiness: s.businessPlain,
      Store: s.store,
      Restaurant: s.restaurant,
      CafeOrCoffeeShop: s.cafe,
      ProfessionalService: s.professionalService,
    },
    'LocalBusiness',
    { when: is('localBusiness') },
  ),
  telephone: field.text(s.telephone, '', {
    mono: true,
    maxLength: 40,
    when: is('localBusiness'),
  }),
  locationName: field.text(s.locationName, '', { maxLength: 200, when: is('event') }),
  street: field.text(s.street, '', { maxLength: 200, when: is('localBusiness', 'event') }),
  locality: field.text(s.locality, '', { maxLength: 100, when: is('localBusiness', 'event') }),
  region: field.text(s.region, '', { maxLength: 100, when: is('localBusiness', 'event') }),
  postalCode: field.text(s.postalCode, '', {
    mono: true,
    maxLength: 20,
    when: is('localBusiness', 'event'),
  }),
  country: field.text(s.country, '', {
    mono: true,
    maxLength: 2,
    help: s.countryHelp,
    when: is('localBusiness', 'event'),
  }),
  priceRange: field.text(s.priceRange, '', {
    maxLength: 40,
    placeholder: '$$',
    when: is('localBusiness'),
  }),
  openingHours: field.text(s.openingHours, '', {
    multiline: true,
    mono: true,
    maxLength: 2000,
    placeholder: s.hoursPlaceholder,
    help: s.openingHoursHelp,
    when: is('localBusiness'),
  }),

  startDate: dateField(s.startDate, ['event']),
  endDate: dateField(s.endDate, ['event']),
  attendance: field.segmented(
    s.attendance,
    { offline: s.inPerson, online: s.online, mixed: s.mixed },
    'offline',
    { when: is('event') },
  ),
  organizerName: field.text(s.organizerName, '', { maxLength: 200, when: is('event') }),

  prepMinutes: field.number(s.prepMinutes, 0, {
    min: 0,
    max: 100_000,
    step: 5,
    when: is('recipe'),
  }),
  cookMinutes: field.number(s.cookMinutes, 0, {
    min: 0,
    max: 100_000,
    step: 5,
    when: is('recipe'),
  }),
  recipeYield: field.text(s.recipeYield, '', {
    maxLength: 100,
    placeholder: s.yieldPlaceholder,
    when: is('recipe'),
  }),
  recipeCategory: field.text(s.recipeCategory, '', { maxLength: 100, when: is('recipe') }),
  recipeCuisine: field.text(s.recipeCuisine, '', { maxLength: 100, when: is('recipe') }),
  ingredients: field.text(s.ingredients, '', {
    multiline: true,
    maxLength: 20_000,
    help: s.ingredientsHelp,
    when: is('recipe'),
  }),
  instructions: field.text(s.instructions, '', {
    multiline: true,
    maxLength: 50_000,
    help: s.instructionsHelp,
    when: is('recipe'),
  }),

  wrap: field.toggle(s.wrap, true),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
