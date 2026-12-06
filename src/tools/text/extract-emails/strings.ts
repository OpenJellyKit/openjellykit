import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/extract-emails', {
  find: 'Find',
  findEmails: 'Email addresses',
  findUrls: 'Links',
  unique: 'Remove duplicates',
  order: 'Order',
  orderSorted: 'A to Z',
  orderAppearance: 'As found',
  inputLabel: 'Text to search',
  inputPlaceholder: 'Paste text, a web page’s source, a CSV or an email thread',
  outputLabel: 'Found',
  sample:
    'Hi team,\n\nThanks for coming to the launch review. Slides are at https://intranet.example.com/launch/review-deck?v=3 and the recording is on www.example.org/videos/launch.\n\nQuestions about pricing go to Maria Lopez <maria.lopez@example.com>; anything about the press release to press@example.org (cc: Jon.Park@Example.com). Please reply to maria.lopez@example.com by Friday.\n\nDocs: https://docs.example.com/guides/launch_(2026). Thanks!',

  foundEmails: (count: number, repeats: number) =>
    `${count === 1 ? '1 email address' : `${formatNumber(count, 0)} email addresses`}${
      repeats ? `, ${formatNumber(repeats, 0)} duplicate${repeats === 1 ? '' : 's'} removed` : ''
    }.`,
  foundUrls: (count: number, repeats: number) =>
    `${count === 1 ? '1 link' : `${formatNumber(count, 0)} links`}${
      repeats ? `, ${formatNumber(repeats, 0)} duplicate${repeats === 1 ? '' : 's'} removed` : ''
    }.`,
  noEmails: 'No email addresses found in this text.',
  noUrls: 'No links starting with http://, https:// or www. found in this text.',
});
