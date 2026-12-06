import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/gcd-lcm-calculator', {
  numbers: 'Whole numbers',
  numbersHelp: 'Two or more, separated by commas, spaces or new lines.',
  numbersPlaceholder: '12, 18, 30',
  inputTitle: 'Numbers',
  resultTitle: 'Result',
  gcd: 'Greatest common divisor (GCD)',
  lcm: 'Least common multiple (LCM)',
  digits: (count: number) => `${count.toLocaleString('en-US')} digits`,
  fullGcd: 'GCD in full',
  fullLcm: 'LCM in full',
  needTwo: 'Enter at least two whole numbers.',
  tooMany: (max: number) => `Enter at most ${max} numbers.`,
  inEntry: (position: number, message: string) => `Number ${position}: ${message}`,
  summary: (gcd: string, lcm: string) => `GCD ${gcd}, LCM ${lcm}`,
  coprime: 'The GCD is 1, so these numbers share no factor: they are coprime.',
  negatives: 'Signs are ignored: the GCD and LCM are defined on the sizes of the numbers.',
  allZero: 'Every number is zero. By convention the GCD of zeros is 0.',
  someZero: 'One of the numbers is zero. The only multiple of zero is 0, so the LCM is 0.',
  euclid: 'Euclid’s algorithm',
  step: 'Step',
  division: 'Division',
  divisionText: (dividend: string, quotient: string, divisor: string, remainder: string) =>
    `${dividend} = ${quotient} × ${divisor} + ${remainder}`,
  pairHeading: (a: string, b: string, result: string) => `gcd(${a}, ${b}) = ${result}`,
  stepsCut: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total.toLocaleString('en-US')} division steps.`,
  lcmWorking: 'LCM working',
  lcmStep: (a: string, b: string) => `lcm(${a}, ${b})`,
  lcmFormula: (a: string, b: string, gcd: string, result: string) =>
    `${a} × ${b} ÷ ${gcd} = ${result}`,
});
