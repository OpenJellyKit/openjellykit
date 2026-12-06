import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/regex-escape', {
  flavor: 'For',
  javascript: 'JavaScript',
  other: 'PCRE, Python, Java, .NET, Go',
  flavorHelp:
    'JavaScript escapes only what it must, so the result also works with the u and v flags.',
  form: 'Write as',
  pattern: 'Pattern',
  literal: '/Literal/',
  string: 'String',
  formHelp: 'String doubles each backslash, ready for new RegExp("…").',
  perLine: 'Each line is an alternative',
  perLineHelp: 'Matches any one of the lines, longest first. Empty and repeated lines are skipped.',
  inputLabel: 'Text to match literally',
  inputPlaceholder: 'e.g. price (USD): $4.99?',
  outputLabel: 'Escaped',
  sample: 'Total (incl. VAT): $1,299.00 [approx.] *final*?',
});
