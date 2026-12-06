import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  buildSchema,
  calculate,
  checkDate,
  faqPairs,
  isoDuration,
  openingHours,
  render,
} from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

const base = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });
const blank = (type: Inputs['type'], over: Partial<Inputs> = {}): Inputs =>
  base({
    type,
    name: 'Thing',
    description: '',
    url: '',
    image: '',
    brand: '',
    sku: '',
    price: '',
    currency: '',
    faqText: '',
    ...over,
  });

describe('product', () => {
  it('writes the sample product exactly', () => {
    expect(buildSchema(base()).data).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Stoneware Mug, Sea Glaze',
      description: 'A 350 ml wheel-thrown stoneware mug, dipped by hand in a blue-green glaze.',
      image: 'https://example.com/images/sea-glaze-mug.jpg',
      sku: 'MUG-SEA-350',
      brand: { '@type': 'Brand', name: 'Clay & Kiln Studio' },
      url: 'https://example.com/shop/sea-glaze-mug/',
      offers: {
        '@type': 'Offer',
        price: '32.00',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: 'https://example.com/shop/sea-glaze-mug/',
      },
    });
  });

  it('adds a rating, and warns when there is neither price nor rating', () => {
    const rated = buildSchema(blank('product', { ratingValue: '4.5', reviewCount: '12' }));
    expect(rated.data.aggregateRating).toEqual({
      '@type': 'AggregateRating',
      ratingValue: '4.5',
      bestRating: '5',
      reviewCount: '12',
    });
    expect(rated.warnings).toEqual([]);
    expect(buildSchema(blank('product')).warnings).toEqual([s.noOffer]);
  });

  it('checks prices, currencies and ratings', () => {
    expect(() => buildSchema(blank('product', { price: '€24' }))).toThrow(s.badPrice('€24'));
    expect(() => buildSchema(blank('product', { price: '1,50' }))).toThrow(s.badPrice('1,50'));
    expect(() => buildSchema(blank('product', { price: '5' }))).toThrow(s.noCurrency);
    expect(() => buildSchema(blank('product', { price: '5', currency: 'EURO' }))).toThrow(
      ToolError,
    );
    expect(
      buildSchema(blank('product', { price: '5', currency: 'eur' })).data.offers,
    ).toMatchObject({ priceCurrency: 'EUR' });
    expect(() => buildSchema(blank('product', { ratingValue: '6', reviewCount: '3' }))).toThrow(
      s.badRating('6'),
    );
    expect(() => buildSchema(blank('product', { ratingValue: '4', reviewCount: '2.5' }))).toThrow(
      s.badCount('2.5'),
    );
    expect(() => buildSchema(blank('product', { ratingValue: '4' }))).toThrow(s.ratingNeedsCount);
  });
});

describe('article', () => {
  it('writes every article field', () => {
    const { data } = buildSchema(
      blank('article', {
        articleType: 'BlogPosting',
        name: 'Firing notes',
        authorName: 'Ana Ruiz',
        publisherName: 'Studio',
        datePublished: '2026-11-30',
        dateModified: '2026-12-01T09:30:00+01:00',
        url: 'https://example.com/blog/firing/',
      }),
    );
    expect(data).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: 'Firing notes',
      author: { '@type': 'Person', name: 'Ana Ruiz' },
      publisher: { '@type': 'Organization', name: 'Studio' },
      datePublished: '2026-11-30',
      dateModified: '2026-12-01T09:30:00+01:00',
      mainEntityOfPage: 'https://example.com/blog/firing/',
    });
  });
});

describe('faq', () => {
  it('pairs questions and answers, joining continued lines', () => {
    expect(faqPairs('Q: One?\nA: First line\nsecond line\n\nq) Two\npart two?\na. Yes')).toEqual([
      { question: 'One?', answer: 'First line second line' },
      { question: 'Two part two?', answer: 'Yes' },
    ]);
  });

  it('builds FAQPage markup from the sample', () => {
    const { data } = buildSchema(base({ type: 'faq', url: '' }));
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity).toHaveLength(2);
    expect((data.mainEntity as Record<string, unknown>[])[0]).toEqual({
      '@type': 'Question',
      name: 'Are the mugs dishwasher safe?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. The glaze is fired at 1,240 °C and stands up to everyday dishwasher use.',
      },
    });
  });

  it('says what is wrong with a malformed list', () => {
    expect(() => faqPairs('')).toThrow(s.noFaq);
    expect(() => faqPairs('Hello\nQ: x\nA: y')).toThrow(s.faqStray(1));
    expect(() => faqPairs('Q: x\nQ: y\nA: z')).toThrow(s.faqNoAnswer('x'));
    expect(() => faqPairs('Q: x')).toThrow(s.faqNoAnswer('x'));
    expect(() => faqPairs('A: orphan')).toThrow(s.faqStray(1));
    expect(() => faqPairs('Q:\nA: An answer')).toThrow(s.faqNoQuestion('An answer'));
    expect(faqPairs('Q:\nWhat now?\nA: This.')).toEqual([
      { question: 'What now?', answer: 'This.' },
    ]);
  });
});

describe('local business', () => {
  it('writes the address and opening hours', () => {
    const { data, warnings } = buildSchema(
      blank('localBusiness', {
        businessType: 'CafeOrCoffeeShop',
        telephone: '+44 20 7946 0000',
        street: '12 Kiln Lane',
        locality: 'Bristol',
        postalCode: 'BS1 4DJ',
        country: 'gb',
        openingHours: 'Mo-Fr 08:00-17:30\n Sa,Su  10:00-16:00 ',
      }),
    );
    expect(data).toMatchObject({
      '@type': 'CafeOrCoffeeShop',
      telephone: '+44 20 7946 0000',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '12 Kiln Lane',
        addressLocality: 'Bristol',
        postalCode: 'BS1 4DJ',
        addressCountry: 'GB',
      },
      openingHours: ['Mo-Fr 08:00-17:30', 'Sa,Su 10:00-16:00'],
    });
    expect(warnings).toEqual([]);
    expect(buildSchema(blank('localBusiness')).warnings).toEqual([s.noAddress]);
  });

  it('refuses malformed hours and countries', () => {
    expect(() => openingHours('Monday 9-5')).toThrow(s.badHours(1, 'Monday 9-5'));
    expect(() => openingHours('Mo-Fr 09:00-25:00')).toThrow(ToolError);
    expect(openingHours('Mo-Su 00:00-24:00')).toEqual(['Mo-Su 00:00-24:00']);
    expect(() => buildSchema(blank('localBusiness', { country: 'G1' }))).toThrow(
      s.badCountry('G1'),
    );
  });
});

describe('event', () => {
  it('writes a mixed event with both locations and an offer', () => {
    const { data } = buildSchema(
      blank('event', {
        startDate: '2026-12-12T18:00+00:00',
        endDate: '2026-12-12T21:00+00:00',
        attendance: 'mixed',
        locationName: 'Kiln Hall',
        locality: 'Bristol',
        url: 'https://example.com/e',
        price: '10',
        currency: 'GBP',
        availability: 'PreOrder',
      }),
    );
    expect(data.eventAttendanceMode).toBe('https://schema.org/MixedEventAttendanceMode');
    expect(data.location).toEqual([
      {
        '@type': 'Place',
        name: 'Kiln Hall',
        address: { '@type': 'PostalAddress', addressLocality: 'Bristol' },
      },
      { '@type': 'VirtualLocation', url: 'https://example.com/e' },
    ]);
    expect(data.offers).toMatchObject({ availability: 'https://schema.org/PreOrder' });
  });

  it('needs a start, ends after it, and warns without a venue', () => {
    expect(() => buildSchema(blank('event'))).toThrow(s.noStart);
    expect(() =>
      buildSchema(blank('event', { startDate: '2026-12-12', endDate: '2026-12-11' })),
    ).toThrow(s.endBeforeStart);
    expect(() =>
      buildSchema(blank('event', { startDate: '2026-12-12T18:00', endDate: '2026-12-12T10:00' })),
    ).toThrow(s.endBeforeStart);
    expect(() =>
      buildSchema(
        blank('event', { startDate: '2026-12-12T18:00Z', endDate: '2026-12-12T19:00+02:00' }),
      ),
    ).toThrow(s.endBeforeStart);
    expect(
      buildSchema(blank('event', { startDate: '2026-12-12T18:00', endDate: '2026-12-12' })).data
        .endDate,
    ).toBe('2026-12-12');
    expect(buildSchema(blank('event', { startDate: '2026-12-12' })).warnings).toEqual([
      s.noLocation,
    ]);
    expect(
      buildSchema(blank('event', { startDate: '2026-12-12', attendance: 'online' })).warnings,
    ).toEqual([]);
  });
});

describe('recipe', () => {
  it('writes durations, ingredients and steps', () => {
    const { data, warnings } = buildSchema(
      blank('recipe', {
        image: 'https://example.com/soup.jpg',
        prepMinutes: 15,
        cookMinutes: 75,
        recipeYield: '4 servings',
        ingredients: '2 leeks\n\n 1 l stock ',
        instructions: 'Chop.\nSimmer.',
      }),
    );
    expect(data).toMatchObject({
      prepTime: 'PT15M',
      cookTime: 'PT1H15M',
      totalTime: 'PT1H30M',
      recipeYield: '4 servings',
      recipeIngredient: ['2 leeks', '1 l stock'],
      recipeInstructions: [
        { '@type': 'HowToStep', text: 'Chop.' },
        { '@type': 'HowToStep', text: 'Simmer.' },
      ],
    });
    expect(warnings).toEqual([]);
    expect(buildSchema(blank('recipe')).warnings).toEqual([s.noImageRecipe]);
  });

  it('formats durations', () => {
    expect(isoDuration(0)).toBe('PT0M');
    expect(isoDuration(60)).toBe('PT1H');
    expect(isoDuration(61)).toBe('PT1H1M');
    expect(isoDuration(1500)).toBe('PT25H');
  });
});

describe('checks shared by every type', () => {
  it('needs a name and full addresses', () => {
    expect(() => buildSchema(blank('product', { name: ' ' }))).toThrow(new ToolError(s.noName));
    expect(() => buildSchema(blank('product', { url: '/shop' }))).toThrow(s.badUrl(s.url));
    expect(() => buildSchema(blank('product', { image: 'data:image/png;base64,x' }))).toThrow(
      s.badUrl(s.image),
    );
  });

  it('validates dates against the calendar', () => {
    expect(checkDate('2024-02-29', 'X')).toBe('2024-02-29');
    expect(() => checkDate('2025-02-29', 'X')).toThrow(s.badDate('X', '2025-02-29'));
    expect(() => checkDate('12/01/2026', 'X')).toThrow(ToolError);
    expect(() => checkDate('2026-12-01T24:00', 'X')).toThrow(ToolError);
    expect(checkDate('2026-12-01T09:30:15.5Z', 'X')).toBe('2026-12-01T09:30:15.5Z');
  });
});

describe('render', () => {
  it('neutralises a closing script tag inside a value and keeps the JSON equal', () => {
    const data = {
      '@context': 'https://schema.org',
      name: '</script><img src=x onerror=alert(1)>',
    };
    const html = render(data, true);
    expect(html.split('</script>')).toHaveLength(2);
    const json = html.replace(/^<script[^>]*>\n/, '').replace(/\n<\/script>$/, '');
    expect(JSON.parse(json)).toEqual(data);
    expect(render(data, false)).toBe(JSON.stringify(data, null, 2));
  });

  it('keeps Unicode as written', () => {
    const text = render({ name: 'Café ☕️ 日本 👩‍👩‍👧' }, false);
    expect(text).toContain('Café ☕️ 日本 👩‍👩‍👧');
  });

  it('handles a very long FAQ', () => {
    const faq = Array.from({ length: 500 }, (_, i) => `Q: Question ${i}?\nA: Answer ${i}.`).join(
      '\n',
    );
    const readout = calculate(base({ type: 'faq', faqText: faq }));
    expect(readout.summary?.text).toBe(s.ready(s.faq));
  });
});
