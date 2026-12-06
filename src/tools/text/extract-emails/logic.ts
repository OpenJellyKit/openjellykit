import { arrange, findEmails, findUrls } from '@/engines/text-extract';
import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Extraction = { output: string; notice: { tone: Tone; text: string } };

/** One item per line, ready to paste into a spreadsheet or a mailing list. */
export function extract(input: string, options: Options): Extraction {
  const emails = options.find === 'emails';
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
