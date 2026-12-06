import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'random-picker',
  category: 'calc',
  title: 'Random Picker',
  description:
    'Paste a list of names or options and fairly pick one or more winners, or shuffle the whole list into a random order.',
  intro:
    'Paste a list, one entry per line or separated by commas, and draw a winner, several winners, or a complete random order. Use it for giveaways, choosing who presents first, splitting chores, or settling where to eat.\n\nEvery draw uses your browser’s cryptographic random generator, no entry can win twice in one draw, and each entry has exactly the same chance. Your list stays in this page: it is not saved or sent anywhere.',
  keywords: [
    'name picker',
    'random name picker',
    'winner picker',
    'giveaway picker',
    'raffle draw',
    'list randomizer',
    'shuffle list',
    'choose for me',
    'decision maker',
    'draw names from a hat',
    'random order',
  ],
  related: [
    'calc/random-number-generator',
    'calc/dice-roller',
    'calc/random-name-generator',
    'security/password-generator',
  ],
  howItWorks: [
    'The list is split into entries, trimmed, and blank entries are dropped. With Merge duplicates on, entries that differ only in case or accent encoding count once.',
    'Winners are drawn without replacement using a partial Fisher–Yates shuffle, with random positions from crypto.getRandomValues and rejection sampling, so every entry is equally likely.',
    'Shuffle runs the same shuffle over the whole list, which makes every possible order equally likely.',
  ],
  faq: [
    {
      q: 'Is the pick really fair?',
      a: 'Yes. Each position is chosen with the browser’s cryptographic generator, and values that would favour some entries are discarded and redrawn. Nothing about an entry, its length or its place in the list changes its chance.',
    },
    {
      q: 'What happens if a name is on the list twice?',
      a: 'By default it has two chances, as a ticket bought twice would. Turn on Merge duplicates to give every distinct entry exactly one chance.',
    },
    {
      q: 'How long can the list be?',
      a: 'Up to 10,000 entries and 200,000 characters. For more, split the list and draw from each part.',
    },
    {
      q: 'Is there a spinning wheel?',
      a: 'No. The result appears straight away, which is quicker and works the same with ten entries or ten thousand. If you need to show the draw to an audience, share your screen as you press Generate.',
    },
  ],
});
