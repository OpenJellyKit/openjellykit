import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/permutation-combination', {
  n: 'n (items to choose from)',
  r: 'r (items chosen)',
  rangeHelp: (max: string) => `Whole numbers from 0 to ${max}.`,
  focus: 'Show the exact value of',
  nCr: 'Combinations',
  nPr: 'Permutations',
  nCrRep: 'Combinations with repetition',
  nPrRep: 'Permutations with repetition',
  inputTitle: 'Choose r from n',
  resultTitle: 'Counts',
  enterBoth: 'Enter both n and r.',
  notWhole: 'n and r must be whole numbers.',
  negative: 'n and r cannot be negative.',
  tooLarge: (max: string) => `This tool works with n and r up to ${max}.`,
  tooLargeDetail: 'Beyond that the exact answers run to tens of thousands of digits.',
  nCrStat: 'C(n, r), order ignored',
  nPrStat: 'P(n, r), order matters',
  nCrRepStat: 'Combinations with repetition',
  nPrRepStat: 'Permutations with repetition',
  digits: (count: string) => (count === '1' ? '1 digit' : `${count} digits`),
  exactValue: (name: string) => `Exact value: ${name}`,
  formulas: 'Formulas with your numbers',
  rOverN:
    'r is larger than n, so without repetition there is no way to choose: those counts are 0. With repetition, items can be picked again, so r can exceed n.',
  emptyChoice: 'Choosing nothing can be done in exactly one way, so every count is 1 when r is 0.',
  noItems: 'With n = 0 and r > 0 there is nothing to pick, so even with repetition the count is 0.',
  summary: (n: string, r: string, combinations: string, permutations: string) =>
    `Choosing ${r} of ${n}: ${combinations} ${combinations === '1' ? 'combination' : 'combinations'}, ${permutations} ${permutations === '1' ? 'permutation' : 'permutations'}.`,
});
