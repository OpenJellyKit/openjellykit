import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/star-prompt', {
  regionLabel: (name: string) => `Support ${name} on GitHub`,
  badge: 'Open source',
  title: (name: string) => `Enjoying ${name}?`,
  body: 'Free, private, and offline. A star on GitHub helps others find it.',
  starOnGitHub: 'Star on GitHub',
  starTitle: (name: string) => `Star ${name} on GitHub (opens in a new tab)`,
  dismiss: 'Dismiss',
});
