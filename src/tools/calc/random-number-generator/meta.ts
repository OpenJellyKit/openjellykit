import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'random-number-generator',
  category: 'calc',
  title: 'Random Number Generator',
  description:
    'Draw fair random whole numbers or decimals in any range, one or thousands at once, with optional no-repeat and sorted output.',
  intro:
    'Pick a range and get a random number from it, or up to 10,000 at once. Both ends of the range can come up, every value in between is exactly as likely as any other, and the numbers come from your browser’s cryptographic random generator rather than a predictable formula.\n\nTurn on No repeats to draw like names from a hat, for raffles, lottery-style picks or sampling rows from a list. Decimals are supported to up to ten places, and results can be sorted and copied or downloaded as a list.',
  keywords: [
    'rng',
    'random integer',
    'number picker',
    'lottery numbers',
    'raffle',
    'random decimal',
    'pick a number',
    'unique random numbers',
    'no duplicates',
    'random sample',
  ],
  related: [
    'calc/dice-roller',
    'calc/random-picker',
    'security/password-generator',
    'code/uuid-generator',
    'calc/random-name-generator',
  ],
  howItWorks: [
    'Random values come from crypto.getRandomValues, the generator browsers provide for security work.',
    'Values that would make some numbers slightly more likely than others are thrown away and drawn again (rejection sampling), so the result is exactly uniform.',
    'Decimals are drawn as whole numbers of their smallest step: 0.00 to 1.00 is 101 equally likely values, both ends included.',
    'Without repeats, a subset is chosen by Floyd’s algorithm and then shuffled, so every combination and every order is equally likely.',
  ],
  faq: [
    {
      q: 'Are the numbers truly random?',
      a: 'They come from the browser’s cryptographically secure generator, which is seeded from the operating system’s entropy and is suitable for passwords and keys. That is far less predictable than the pseudo-random functions most calculators use.',
    },
    {
      q: 'Can it pick lottery numbers without duplicates?',
      a: 'Yes. Set the range (for example 1 to 49), set how many, and turn on No repeats. Each number appears at most once, and every combination is equally likely, which also means no combination is more likely to win.',
    },
    {
      q: 'What are the limits?',
      a: 'Up to 10,000 numbers per draw, ends within about ±9 quadrillion (the largest whole numbers a browser handles exactly), and up to ten decimal places as long as the range in steps stays within that size.',
    },
    {
      q: 'Can I use it for an official prize draw?',
      a: 'The draw itself is fair, but nothing records it: no one else can verify which numbers came up. If a draw must be auditable, have a witness watch it or use a service that publishes its results.',
    },
  ],
});
