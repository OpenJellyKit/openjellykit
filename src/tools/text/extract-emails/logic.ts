import {
  arrange,
  findEmails,
  findUrls,
  orderTally,
  scanHashtags,
  scanMentions,
  tally,
  tallyLines,
  type Found,
  type TallyOrder,
} from '@/engines/text-extract';
import { ToolError } from '@/lib/errors';
import type { Tone } from '@/lib/readout';
import { byteLength } from '@/lib/text';
import { extractNumbers } from './numbers';
import type { Find, Options } from './options';
import { extractPhoneNumbers } from './phones';
import { s } from './strings';

export type Extraction = { output: string; notice: { tone: Tone; text: string } };

export type TallyOptions = { order: TallyOrder; counts: boolean; mergeCase: boolean };

const MB = 1024 * 1024;

/**
 * The most text each find reads at a time, where that is less than the page takes. Exact decimal
 * arithmetic and the phone-number shapes cost more per character than the single pass the other
 * finds make, and all of it runs on the page's own thread.
 */
export const FIND_LIMITS: Partial<Record<Find, number>> = { numbers: MB, phones: 2 * MB };

/** One item per line, ready to paste into a spreadsheet or a mailing list. */
function extractAddresses(input: string, find: 'emails' | 'urls', options: Options): Extraction {
  const emails = find === 'emails';
  const all = emails ? findEmails(input) : findUrls(input);
  if (all.length === 0) {
    return { output: '', notice: { tone: 'warn', text: emails ? s.noEmails : s.noUrls } };
  }
  // Email addresses are compared without regard to case; link paths can be case sensitive.
  const items = arrange(all, { unique: options.unique, order: options.order }, emails);
  const repeats = all.length - items.length;
  return {
    output: items.join('\n'),
    notice: {
      tone: 'info',
      text: emails ? s.foundEmails(items.length, repeats) : s.foundUrls(items.length, repeats),
    },
  };
}

/** Each tag or handle once, with how often it appears. */
function tallied(
  found: Found[],
  options: TallyOptions,
  words: { none: string; found: (total: number, distinct: number) => string },
): Extraction {
  if (found.length === 0) return { output: '', notice: { tone: 'info', text: words.none } };
  const items = orderTally(tally(found), options.order);
  return {
    output: tallyLines(items, options.counts),
    notice: { tone: 'ok', text: words.found(found.length, items.length) },
  };
}

export function extractHashtags(text: string, options: TallyOptions): Extraction {
  return tallied(scanHashtags(text, options.mergeCase), options, {
    none: s.noHashtags,
    found: s.foundHashtags,
  });
}

export function extractMentions(text: string, options: TallyOptions): Extraction {
  return tallied(scanMentions(text, options.mergeCase), options, {
    none: s.noMentions,
    found: s.foundMentions,
  });
}

/** Turns away text that is over what the chosen find reads, before any of it is scanned. */
function checkFindLimit(input: string, find: Find): void {
  const limit = FIND_LIMITS[find];
  // Every UTF-16 unit is between one and three UTF-8 bytes, so most text is settled by its length.
  if (limit === undefined || input.length * 3 <= limit) return;
  const size = input.length > limit ? input.length : byteLength(input);
  if (size <= limit) return;
  throw new ToolError(
    find === 'numbers' ? s.tooMuchForNumbers(size, limit) : s.tooMuchForPhones(size, limit),
    { detail: s.tooMuchDetail },
  );
}

/** What the Find field asks for, pulled out of the text, with a remark on what was found. */
export function extract(input: string, options: Options): Extraction {
  checkFindLimit(input, options.find);
  switch (options.find) {
    case 'emails':
    case 'urls':
      return extractAddresses(input, options.find, options);
    case 'hashtags':
    case 'mentions': {
      const tallyOptions = {
        order: options.tallyOrder,
        counts: options.counts,
        mergeCase: options.mergeCase,
      };
      return options.find === 'hashtags'
        ? extractHashtags(input, tallyOptions)
        : extractMentions(input, tallyOptions);
    }
    case 'numbers':
      return extractNumbers(input, {
        separators: options.separators,
        negatives: options.negatives,
        order: options.numOrder,
        unique: options.numUnique,
      });
    case 'phones':
      return extractPhoneNumbers(input, {
        format: options.phoneFormat,
        countryCode: options.countryCode,
        dropTrunkZero: options.dropTrunkZero,
        unique: options.unique,
      });
  }
}
