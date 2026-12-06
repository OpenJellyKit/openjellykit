import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'basic-calculator',
  category: 'calc',
  title: 'Basic Calculator with Memory and Tape',
  description:
    'A plain calculator with big keys for adding, subtracting, multiplying and dividing, plus percent, memory and a tape of past sums you can copy.',
  intro:
    'A simple keypad calculator for everyday sums: a shopping total, a split bill, a quick check of an invoice. Tap the keys, click them or type on your keyboard. Percent, sign change and the four memory keys work the way they do on a desk calculator.\n\nEvery sum you finish with = is written to a tape beside the keypad, so you can look back over your working and copy it all in one go. The arithmetic is done in decimal rather than binary, so 0.1 + 0.2 gives exactly 0.3.',
  keywords: [
    'calculator',
    'simple calculator',
    'online calculator',
    'four function calculator',
    'adding machine',
    'desk calculator',
    'percent key',
    'memory plus',
    'calculator tape',
    'add numbers',
  ],
  related: [
    'calc/scientific-calculator',
    'calc/percentage-calculator',
    'calc/fraction-calculator',
    'calc/big-number-calculator',
    'calc/rounding-calculator',
  ],
  howItWorks: [
    'Keys are worked left to right as they are pressed, as on a pocket calculator: 2 + 3 × 4 gives 20. Use the scientific calculator when you need the usual order of operations.',
    'Numbers are added, subtracted, multiplied and divided as exact decimals, and a result shows up to 16 significant digits. Very large or very small results switch to scientific form, such as 1.5e+20.',
    'Pressing = again repeats the last operation, so 2 + 3 = = gives 8. With + or −, the % key works a percentage of the first number: 200 + 10 % = gives 220.',
    'The memory and the tape are kept in the page only. They are gone when you close or reload it, and nothing you type leaves your device.',
  ],
  faq: [
    {
      q: 'Why does 0.1 + 0.2 show 0.3 here when some calculators show 0.30000000000000004?',
      a: 'Many programs store numbers in binary, where 0.1 cannot be held exactly. This calculator works in decimal, the way you would on paper, so sums of money and measurements come out exactly.',
    },
    {
      q: 'Can I use my keyboard?',
      a: 'Yes. Type digits and + − * / as usual. Enter or = gives the result, % works a percentage, Backspace deletes a digit, Delete clears the entry, Esc clears everything and F9 changes the sign. Tab moves between the keys, and Space presses the one in focus.',
    },
    {
      q: 'How does the % key work?',
      a: 'After + or −, it turns the number you typed into that percentage of the first number, so 80 − 25 % = gives 60. After × or ÷ it divides your number by 100, so 80 × 25 % = gives 20. On its own, 25 % gives 0.25.',
    },
    {
      q: 'How long is the tape kept?',
      a: 'Until you clear it, reload the page or close it. It holds your last 500 sums. Copy it first if you want to keep it, for example in a note or an email.',
    },
    {
      q: 'What are the limits?',
      a: 'You can type up to 16 digits in one number. A result is shown to 16 significant digits, and one that reaches 10 to the power of 1000 is refused, as is a division by zero, with a message on the display.',
    },
  ],
});
