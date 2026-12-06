import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/email-list-cleaner', {
  letterCase: 'Letter case',
  caseAll: 'All lower case',
  caseDomain: 'Domain only',
  caseKeep: 'As written',
  order: 'Order',
  orderDomain: 'By domain',
  orderAddress: 'A to Z',
  orderOriginal: 'As found',
  separator: 'Separate with',
  separatorLine: 'New lines',
  separatorComma: 'Commas',
  separatorSemicolon: 'Semicolons',
  show: 'Show',
  showClean: 'Clean list',
  showRejected: 'Rejected entries',
  inputLabel: 'Email list',
  inputPlaceholder:
    'Paste addresses one per line, or separated by commas or semicolons. “Name <address>” is fine.',
  outputLabel: 'Result',
  sample:
    'Maria.Lopez@Example.com\n  jon.park@example.org  \nmaria.lopez@example.com\n"Ana Silva" <ana.silva@mail.example.net>\nmailto:press@example.org; sales@EXAMPLE.org\nsupport@example\nbilling@example.com, li.wei@mail.example.net\nhello@@example.com\nzoe@example.org.',

  summary: (kept: number, duplicates: number, rejected: number) =>
    `${pluralize(kept, 'address', 'addresses')} kept, ${pluralize(duplicates, 'duplicate')} removed, ${pluralize(rejected, 'entry', 'entries')} rejected.`,
  nothingValid: (rejected: number) =>
    `No valid addresses found, ${pluralize(rejected, 'entry', 'entries')} rejected. Choose Show: Rejected entries to see them.`,
  noneRejected: 'Every entry is a valid address; nothing was rejected.',
  rejectedSummary: (rejected: number) =>
    `${pluralize(rejected, 'entry', 'entries')} rejected because they are not shaped like an email address.`,
});
