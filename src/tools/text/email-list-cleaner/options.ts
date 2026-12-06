import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  letterCase: field.segmented(
    s.letterCase,
    { all: s.caseAll, domain: s.caseDomain, keep: s.caseKeep },
    'all',
  ),
  order: field.segmented(
    s.order,
    { domain: s.orderDomain, address: s.orderAddress, original: s.orderOriginal },
    'domain',
  ),
  separator: field.segmented(
    s.separator,
    { line: s.separatorLine, comma: s.separatorComma, semicolon: s.separatorSemicolon },
    'line',
  ),
  show: field.segmented(s.show, { clean: s.showClean, rejected: s.showRejected }, 'clean'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
