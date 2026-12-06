import { orderTally, scanHashtags, tally, tallyLines } from '@/engines/text-extract';
import type { Options } from './options';
import { s } from './strings';

export type HashtagResult = { output: string; notice: { tone: 'ok' | 'info'; text: string } };

export function extractHashtags(text: string, options: Options): HashtagResult {
  const found = scanHashtags(text, options.mergeCase);
  if (found.length === 0) return { output: '', notice: { tone: 'info', text: s.noneFound } };
  const items = orderTally(tally(found), options.order);
  return {
    output: tallyLines(items, options.counts),
    notice: { tone: 'ok', text: s.found(found.length, items.length) },
  };
}
