import { defineStrings } from '@/lib/strings';

/**
 * The title and meta description of each page that is not a tool or a category. A title is
 * followed by the site name; together they must come to 30 to 65 characters, and a
 * description to 100 to 160 (src/site/page-copy.test.ts checks both).
 */
export const s = defineStrings('site/page-meta', {
  home: 'Home',
  aboutName: 'About',
  privacyName: 'Privacy',
  termsName: 'Terms of use',
  contactName: 'Contact',
  methodologyName: 'Methodology',
  verifyName: 'Verify',
  licensesName: 'Licenses',
  favoritesName: 'Favorites',
  recentName: 'Recently used',
  settingsName: 'Settings',
  offlineName: 'Offline',
  // A complete title: the site's own domain name already says whose page it is.
  aboutTitle: (domainName: string) => `About ${domainName} · Private Browser Toolbox`,
  aboutDescription: (name: string, tools: number) =>
    `What ${name} is, how its ${tools} free browser-local tools work, and the privacy-first principles behind it.`,
  privacyTitle: 'Privacy: What This Site Can and Cannot See',
  privacyDescription: (name: string) =>
    `How ${name} keeps your files private: every tool runs locally in your browser with zero uploads, no cookies and no cross-site tracking.`,
  termsTitle: 'Terms of Use for the Site and Its Free Tools',
  termsDescription:
    'Plain-language terms for using this site: the tools are free and provided as they are, your files stay yours and on your device, and how to reach us.',
  contactTitle: 'Contact: Report a Problem or Ask a Question',
  contactDescription:
    'How to reach the people behind this site by email: report a broken tool or a wrong result, ask about a licence, or suggest a tool you would like.',
  verifyTitle: 'Verify the Privacy Claims Yourself',
  verifyDescription:
    'See the content security policy that stops this site sending your data to third parties, run a live test of it in your browser, and check it in DevTools.',
  methodologyTitle: 'Methodology: How the Tools Work and Are Tested',
  methodologyDescription:
    'How the tools work and how their results are checked: processing in your browser, formats that follow public standards, and tests against known answers.',
  licensesTitle: 'Open-Source Licenses for the Code This Site Ships',
  licensesDescription:
    'Every third-party component this site ships to your browser: packages, engines, fonts and icons, each with its version, its license and the full license text.',
  favoritesTitle: 'Favorites: The Tools You Starred in This Browser',
  favoritesDescription:
    'The tools you have marked as favorites, kept in this browser only. Nothing is sent to a server, and the list does not follow you to another device.',
  recentTitle: 'Recently Used Tools in This Browser',
  recentDescription:
    'The tools you opened most recently, newest first, stored in this browser only. Only the tool names are kept, never what you did with them.',
  settingsTitle: 'Settings: Theme, Motion and Data Kept Locally',
  settingsDescription:
    'Choose the theme and whether to reduce motion, and erase the favorites, recent tools and settings that this site keeps in your browser.',
  offlineTitle: 'Offline: The Pages and Tools Saved in This Browser',
  offlineDescription:
    'The pages and tools saved in this browser, which open and run with no connection. Every page you visit is kept, with the code it needs to work.',
});
