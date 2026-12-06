import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/prime-checker', {
  number: 'Whole number',
  numberHelp: 'Up to 100 digits. Spaces or underscores between digits are ignored.',
  inputTitle: 'Number',
  resultTitle: 'Result',
  verdict: 'Verdict',
  prime: 'Prime',
  composite: 'Composite',
  neither: 'Neither',
  proven: 'Proven',
  probable: 'Probable prime',
  digits: 'Digits',
  isPrime: (n: string) => `${n} is prime.`,
  isProbablePrime: (n: string) => `${n} is almost certainly prime.`,
  isComposite: (n: string) => `${n} is composite.`,
  isNeither: (n: string) => `${n} is neither prime nor composite.`,
  belowTwo:
    'Prime numbers are whole numbers greater than 1, so 0, 1 and negative numbers are neither prime nor composite.',
  details: 'Details',
  factorization: 'Prime factorization',
  smallestFactor: 'Smallest prime factor',
  divisorCount: 'Number of divisors',
  nextPrime: 'Next prime',
  previousPrime: 'Previous prime',
  none: 'None',
  partial: (count: number) =>
    `${pluralize(count, 'part')} could not be split within the time allowed. Each is composite, but its prime factors are too large to find quickly here, so they are shown in brackets.`,
  probableNote:
    'Above 3.3 × 10²⁴ the Miller-Rabin test is not proven for a fixed set of bases. With the 25 bases used here, a composite number would have to fool every one of them, which is astronomically unlikely.',
});
