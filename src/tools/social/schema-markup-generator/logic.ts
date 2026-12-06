import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

type Json = string | number | boolean | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const TYPE_LABEL: Record<Inputs['type'], string> = {
  article: s.article,
  product: s.product,
  faq: s.faq,
  localBusiness: s.localBusiness,
  event: s.event,
  recipe: s.recipe,
};

const SCHEMA = code`https://schema.org`;

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Lines of a multi-line field, trimmed, blanks dropped. */
export function lines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Adds key: value only when the value is not empty. Keeps the order keys are added in. */
function put(target: JsonObject, key: string, value: Json | undefined): void {
  if (value === undefined || value === '') return;
  if (Array.isArray(value) && value.length === 0) return;
  target[key] = value;
}

export function checkUrl(raw: string, label: string): string {
  const text = raw.trim();
  if (!text) return '';
  let url: URL;
  try {
    if (/\s/.test(text)) throw new TypeError();
    url = new URL(text);
  } catch {
    throw new ToolError(s.badUrl(label));
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ToolError(s.badUrl(label));
  return text;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** ISO 8601 date, or date and time with an optional time zone, as schema.org expects. */
export function checkDate(raw: string, label: string): string {
  const text = raw.trim();
  if (!text) return '';
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/.exec(
      text,
    );
  const bad = () => new ToolError(s.badDate(label, text));
  if (!match) throw bad();
  const [, y, mo, d, h, mi, sec, zh, zm] = match;
  const month = Number(mo);
  if (month < 1 || month > 12) throw bad();
  const day = Number(d);
  if (day < 1 || day > daysInMonth(Number(y), month)) throw bad();
  if (h !== undefined && Number(h) > 23) throw bad();
  if (mi !== undefined && Number(mi) > 59) throw bad();
  if (sec !== undefined && Number(sec) > 59) throw bad();
  if (zh !== undefined && Number(zh) > 23) throw bad();
  if (zm !== undefined && Number(zm) > 59) throw bad();
  return text;
}

/** Minutes as an ISO 8601 duration: 90 → PT1H30M. */
export function isoDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (whole === 0) return code`PT0M`;
  return code`PT${hours ? `${hours}H` : ''}${rest ? `${rest}M` : ''}`;
}

function checkPrice(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  if (!/^\d+(?:\.\d+)?$/.test(text)) throw new ToolError(s.badPrice(text));
  return text;
}

function checkCurrency(raw: string, needed: boolean): string {
  const text = raw.trim();
  if (!text) {
    if (needed) throw new ToolError(s.noCurrency);
    return '';
  }
  if (!/^[A-Za-z]{3}$/.test(text)) throw new ToolError(s.badCurrency(text));
  return text.toUpperCase();
}

function rating(input: Inputs): JsonObject | undefined {
  const value = input.ratingValue.trim();
  const count = input.reviewCount.trim();
  if (!value && !count) return undefined;
  if (!value || !count) throw new ToolError(s.ratingNeedsCount);
  const number = Number(value);
  if (!/^\d+(?:\.\d+)?$/.test(value) || number < 1 || number > 5) {
    throw new ToolError(s.badRating(value));
  }
  if (!/^\d+$/.test(count) || Number(count) < 1) throw new ToolError(s.badCount(count));
  return {
    '@type': code`AggregateRating`,
    ratingValue: value,
    bestRating: '5',
    reviewCount: count,
  };
}

function offer(input: Inputs, url: string): JsonObject | undefined {
  const price = checkPrice(input.price);
  if (!price) return undefined;
  const result: JsonObject = { '@type': code`Offer` };
  put(result, 'price', price);
  put(result, 'priceCurrency', checkCurrency(input.currency, true));
  put(result, 'availability', `${SCHEMA}/${input.availability}`);
  put(result, 'url', url);
  return result;
}

function postalAddress(input: Inputs): JsonObject | undefined {
  const country = input.country.trim();
  if (country && !/^[A-Za-z]{2}$/.test(country)) throw new ToolError(s.badCountry(country));
  const address: JsonObject = { '@type': code`PostalAddress` };
  put(address, 'streetAddress', tidy(input.street));
  put(address, 'addressLocality', tidy(input.locality));
  put(address, 'addressRegion', tidy(input.region));
  put(address, 'postalCode', tidy(input.postalCode));
  put(address, 'addressCountry', country.toUpperCase());
  return Object.keys(address).length > 1 ? address : undefined;
}

const DAY = code`(?:Mo|Tu|We|Th|Fr|Sa|Su)`;
const DAYS = `${DAY}(?:-${DAY})?(?:,${DAY}(?:-${DAY})?)*`;
const TIME = '(?:[01]\\d|2[0-3]):[0-5]\\d|24:00';
const HOURS = new RegExp(`^${DAYS} (?:${TIME})-(?:${TIME})$`);

export function openingHours(text: string): string[] {
  return lines(text).map((line, index) => {
    const tidied = line.replace(/\s+/g, ' ');
    if (!HOURS.test(tidied)) throw new ToolError(s.badHours(index + 1, line));
    return tidied;
  });
}

/** Pairs from "Q: … / A: …" lines; lines with neither prefix continue the one before. */
export function faqPairs(text: string): { question: string; answer: string }[] {
  const pairs: { question: string; answer: string }[] = [];
  let current: { question: string; answer: string } | null = null;
  let into: 'question' | 'answer' = 'question';
  const all = text.split(/\r\n|\r|\n/);
  for (let index = 0; index < all.length; index += 1) {
    const line = (all[index] ?? '').trim();
    if (!line) continue;
    const q = /^q\s*[:.)]\s*/i.exec(line);
    const a = /^a\s*[:.)]\s*/i.exec(line);
    if (q) {
      if (current && !current.answer) throw new ToolError(s.faqNoAnswer(current.question));
      current = { question: line.slice(q[0].length), answer: '' };
      pairs.push(current);
      into = 'question';
    } else if (a) {
      if (!current) throw new ToolError(s.faqStray(index + 1));
      current.answer = tidy(`${current.answer} ${line.slice(a[0].length)}`);
      into = 'answer';
    } else {
      if (!current) throw new ToolError(s.faqStray(index + 1));
      current[into] = tidy(`${current[into]} ${line}`);
    }
  }
  const unasked = pairs.find((pair) => !pair.question && pair.answer);
  if (unasked) throw new ToolError(s.faqNoQuestion(unasked.answer));
  const last = pairs[pairs.length - 1];
  if (last && !last.answer) throw new ToolError(s.faqNoAnswer(last.question));
  if (pairs.length === 0) throw new ToolError(s.noFaq);
  return pairs;
}

export type SchemaResult = { data: JsonObject; warnings: string[] };

export function buildSchema(input: Inputs): SchemaResult {
  const warnings: string[] = [];
  const url = checkUrl(input.url, s.url);
  const data: JsonObject = { '@context': SCHEMA };

  if (input.type === 'faq') {
    data['@type'] = code`FAQPage`;
    put(data, 'url', url);
    data.mainEntity = faqPairs(input.faqText).map(({ question, answer }) => ({
      '@type': code`Question`,
      name: question,
      acceptedAnswer: { '@type': code`Answer`, text: answer },
    }));
    return { data, warnings };
  }

  const name = tidy(input.name);
  if (!name) throw new ToolError(s.noName);
  const description = tidy(input.description);
  const image = checkUrl(input.image, s.image);

  switch (input.type) {
    case 'article': {
      data['@type'] = input.articleType;
      put(data, 'headline', name);
      put(data, 'description', description);
      put(data, 'image', image);
      if (tidy(input.authorName)) {
        data.author = { '@type': code`Person`, name: tidy(input.authorName) };
      }
      if (tidy(input.publisherName)) {
        data.publisher = { '@type': code`Organization`, name: tidy(input.publisherName) };
      }
      put(data, 'datePublished', checkDate(input.datePublished, s.datePublished));
      put(data, 'dateModified', checkDate(input.dateModified, s.dateModified));
      put(data, 'mainEntityOfPage', url);
      break;
    }
    case 'product': {
      data['@type'] = code`Product`;
      put(data, 'name', name);
      put(data, 'description', description);
      put(data, 'image', image);
      put(data, 'sku', tidy(input.sku));
      if (tidy(input.brand)) data.brand = { '@type': code`Brand`, name: tidy(input.brand) };
      put(data, 'url', url);
      const offers = offer(input, url);
      const aggregate = rating(input);
      put(data, 'offers', offers);
      put(data, 'aggregateRating', aggregate);
      if (!offers && !aggregate) warnings.push(s.noOffer);
      break;
    }
    case 'localBusiness': {
      data['@type'] = input.businessType;
      put(data, 'name', name);
      put(data, 'description', description);
      put(data, 'image', image);
      put(data, 'url', url);
      put(data, 'telephone', tidy(input.telephone));
      const address = postalAddress(input);
      put(data, 'address', address);
      put(data, 'priceRange', tidy(input.priceRange));
      put(data, 'openingHours', openingHours(input.openingHours));
      put(data, 'aggregateRating', rating(input));
      if (!address?.streetAddress || !address.addressLocality) warnings.push(s.noAddress);
      break;
    }
    case 'event': {
      data['@type'] = code`Event`;
      put(data, 'name', name);
      put(data, 'description', description);
      put(data, 'image', image);
      const start = checkDate(input.startDate, s.startDate);
      if (!start) throw new ToolError(s.noStart);
      const end = checkDate(input.endDate, s.endDate);
      if (end && end.slice(0, 10) < start.slice(0, 10)) throw new ToolError(s.endBeforeStart);
      // Two times can be compared as instants only when both or neither name a time zone.
      const zoned = (text: string) => /(?:Z|[+-]\d{2}:\d{2})$/.test(text);
      if (
        end.includes('T') &&
        start.includes('T') &&
        zoned(end) === zoned(start) &&
        Date.parse(end) < Date.parse(start)
      ) {
        throw new ToolError(s.endBeforeStart);
      }
      put(data, 'startDate', start);
      put(data, 'endDate', end);
      const mode = { offline: code`Offline`, online: code`Online`, mixed: code`Mixed` }[
        input.attendance
      ];
      data.eventAttendanceMode = `${SCHEMA}/${mode}EventAttendanceMode`;
      const places: JsonObject[] = [];
      if (input.attendance !== 'online') {
        const place: JsonObject = { '@type': code`Place` };
        put(place, 'name', tidy(input.locationName));
        put(place, 'address', postalAddress(input));
        if (Object.keys(place).length > 1) places.push(place);
        else warnings.push(s.noLocation);
      }
      if (input.attendance !== 'offline' && url) {
        places.push({ '@type': code`VirtualLocation`, url });
      }
      if (places.length === 1 && places[0]) data.location = places[0];
      else if (places.length > 1) data.location = places;
      if (tidy(input.organizerName)) {
        data.organizer = { '@type': code`Organization`, name: tidy(input.organizerName) };
      }
      put(data, 'offers', offer(input, url));
      put(data, 'url', url);
      break;
    }
    case 'recipe': {
      data['@type'] = code`Recipe`;
      put(data, 'name', name);
      put(data, 'description', description);
      put(data, 'image', image);
      if (!image) warnings.push(s.noImageRecipe);
      if (tidy(input.authorName)) {
        data.author = { '@type': code`Person`, name: tidy(input.authorName) };
      }
      put(data, 'datePublished', checkDate(input.datePublished, s.datePublished));
      if (input.prepMinutes > 0) data.prepTime = isoDuration(input.prepMinutes);
      if (input.cookMinutes > 0) data.cookTime = isoDuration(input.cookMinutes);
      if (input.prepMinutes > 0 || input.cookMinutes > 0) {
        data.totalTime = isoDuration(input.prepMinutes + input.cookMinutes);
      }
      put(data, 'recipeYield', tidy(input.recipeYield));
      put(data, 'recipeCategory', tidy(input.recipeCategory));
      put(data, 'recipeCuisine', tidy(input.recipeCuisine));
      put(data, 'recipeIngredient', lines(input.ingredients));
      put(
        data,
        'recipeInstructions',
        lines(input.instructions).map((text) => ({ '@type': code`HowToStep`, text })),
      );
      put(data, 'aggregateRating', rating(input));
      put(data, 'url', url);
      break;
    }
  }
  return { data, warnings };
}

/**
 * The JSON, optionally inside a script element. Inside one, every "<" is
 * written as <, which JSON reads as the same character, so a value can
 * never close the element early.
 */
export function render(data: JsonObject, wrap: boolean): string {
  const json = JSON.stringify(data, null, 2);
  if (!wrap) return json;
  return [
    code`<script type="application/ld+json">`,
    json.replace(/</g, '\\u003c'),
    code`</script>`,
  ].join('\n');
}

export function calculate(input: Inputs): Readout {
  const { data, warnings } = buildSchema(input);
  const sections: ReadoutSection[] = [
    { kind: 'code', title: s.resultTitle, text: render(data, input.wrap) },
    ...warnings.map((text): ReadoutSection => ({ kind: 'note', tone: 'warn', text })),
    { kind: 'note', tone: 'info', text: s.testIt },
  ];
  return { summary: { tone: 'ok', text: s.ready(TYPE_LABEL[input.type]) }, sections };
}
