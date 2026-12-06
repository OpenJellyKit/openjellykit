import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_TERM_LENGTH } from './limits';
import { s } from './strings';

export const fields = {
  emails: field.toggle(s.emails, true),
  phones: field.toggle(s.phones, true),
  cards: field.toggle(s.cards, true, { help: s.cardsHelp }),
  ips: field.toggle(s.ips, true),
  mask: field.select(
    s.maskStyle,
    { label: s.maskLabel, block: s.maskBlock, asterisk: s.maskAsterisk, partial: s.maskPartial },
    'label',
  ),
  terms: field.text(s.terms, '', {
    multiline: true,
    placeholder: s.termsPlaceholder,
    help: s.termsHelp,
    maxLength: MAX_TERM_LENGTH * 50,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
