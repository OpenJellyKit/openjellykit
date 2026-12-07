import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/footer', {
  promise: (tagline: string) =>
    `${tagline}. No uploads, no accounts, no ads, no cookies, no third-party trackers: the work happens in this browser tab and the results stay with you.`,
  allCategories: 'All categories',
  categories: 'Categories',
  aboutThisSite: 'About this site',
  site: 'Site',
  allTools: 'All tools',
  about: 'About',
  privacy: 'Privacy',
  methodology: 'Methodology',
  verify: 'Verify privacy',
  independentBefore: 'Independent project — not affiliated with',
  terms: 'Terms of use',
  contact: 'Contact',
  licenses: 'Licenses',
  sourceCode: 'Source code',
  openSource:
    'Free and open source under the MIT License. If it has been useful to you, a star helps other people find it.',
  starOnGitHub: 'Star on GitHub',
  // Said to a screen reader after the name of a link that leaves the site.
  opensInNewTab: '(opens in a new tab)',
  settings: 'Settings',
  favorites: 'Favorites',
  recentlyUsed: 'Recently used',
});
