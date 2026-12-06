import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_NAME = 200;
export const MAX_PURPOSE = 600;

export const fields = {
  kind: field.segmented(s.kind, { mutual: s.mutual, oneWay: s.oneWay }, 'mutual', {
    help: s.kindHelp,
  }),
  firstParty: field.text(s.firstParty, '', {
    placeholder: s.partyPlaceholder,
    maxLength: MAX_NAME,
  }),
  firstAddress: field.text(s.firstAddress, '', {
    placeholder: s.addressPlaceholder,
    maxLength: MAX_NAME,
  }),
  secondParty: field.text(s.secondParty, '', {
    placeholder: s.partyPlaceholder,
    maxLength: MAX_NAME,
  }),
  secondAddress: field.text(s.secondAddress, '', {
    placeholder: s.addressPlaceholder,
    maxLength: MAX_NAME,
  }),
  effectiveDate: field.text(s.effectiveDate, '', {
    placeholder: s.datePlaceholder,
    maxLength: 20,
    help: s.dateHelp,
  }),
  purpose: field.text(s.purpose, s.purposeDefault, {
    multiline: true,
    maxLength: MAX_PURPOSE,
    help: s.purposeHelp,
  }),
  termYears: field.number(s.term, 2, { min: 1, max: 20, step: 1, unit: s.yearsUnit }),
  survivalYears: field.number(s.survival, 3, { min: 0, max: 20, step: 1, unit: s.yearsUnit }),
  governingLaw: field.text(s.governingLaw, '', {
    placeholder: s.lawPlaceholder,
    maxLength: MAX_NAME,
    help: s.lawHelp,
  }),
  nonSolicit: field.toggle(s.nonSolicit, false, { help: s.nonSolicitHelp }),
  firstSigner: field.text(s.firstSigner, '', {
    placeholder: s.signerPlaceholder,
    maxLength: MAX_NAME,
  }),
  secondSigner: field.text(s.secondSigner, '', {
    placeholder: s.signerPlaceholder,
    maxLength: MAX_NAME,
  }),
  pageSize: field.segmented(s.pageSize, { letter: s.letter, a4: s.a4 }, 'letter'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
