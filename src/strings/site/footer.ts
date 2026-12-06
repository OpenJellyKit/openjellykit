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
  settings: 'Settings',
  favorites: 'Favorites',
  recentlyUsed: 'Recently used',
});
