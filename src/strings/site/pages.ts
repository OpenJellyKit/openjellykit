import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/pages', {
  skipToContent: 'Skip to content',
  home: 'Home',
  breadcrumb: 'Breadcrumb',
  toolCount: (count: number) => pluralize(count, 'tool'),
  // The home page's title, description and heading are the ones it was first found by; they
  // carry no tool count, so they do not change every time a tool is added.
  homeTitle: (name: string, tagline: string) => `${name}: ${tagline}`,
  homeHeading: (tagline: string) => `${tagline}.`,
  homeStats: (tools: number, categories: number) =>
    `${pluralize(tools, 'free tool')} · ${categories} categories · 0 uploads · 0 ads`,
  homeLead: (name: string, tools: number) =>
    `${tools} private browser tools for PDFs, images, audio, video, code, data, design and text. Every ${name} tool runs locally on your device — works offline, with zero uploads, no accounts, no ads and no cookies.`,
  browseByCategory: 'Browse by category',
  browseAllTools: (tools: number) => `Browse all ${tools} tools`,
  popularTools: 'Popular tools',
  // Written around the key itself: Press / anywhere to search
  pressKeyBefore: 'Press',
  pressKeyAfter: 'anywhere to search',
  privateByConstruction: (name: string) => `Why ${name} is private by construction`,
  thereIsNoServer: (name: string) =>
    `There is no server behind ${name} to send your files to. Every tool is a small program that your browser downloads and runs on its own.`,
  yourFilesStayPut: 'Your files stay put',
  documentsPhotosAndRecordings:
    'Documents, photos and recordings are opened from your disk into this tab and saved straight back. Confidential material is fine here.',
  worksOffline: 'Works offline',
  everyToolYouOpen:
    'Every tool you open is saved in this browser. Disconnect, reload, and it still opens and runs. That is the simplest way to see for yourself that nothing is being sent.',
  nothingToSetUp: 'Nothing to set up',
  noAccountNoInstall:
    'No account, no ads, no install, and no limits tied to a plan. Favorites and settings live in this browser and nowhere else.',
  readHowPrivacyWorksHere: 'Read how privacy works here',
  // The line under the hero, written around the licence's name: 100% open source [MIT] on GitHub
  heroOpenSourceBefore: '100% open source',
  heroOpenSourceLicense: 'MIT',
  heroOpenSourceAfter: 'on GitHub',
  openSourceEyebrow: 'Open source · MIT License',
  openSourceHeading: 'Built in the open',
  openSourcePitch: (name: string) =>
    `Every tool, the offline support and each security header of ${name} is public under the MIT License. Read the code, hold it against what this page promises, or build a copy of your own.`,
  openSourceStarInvite:
    'If these tools have saved you some time, a star on GitHub is the kindest way to say so. It takes a second, and it helps other people find them.',
  openSourceVerify: 'Verify the privacy claims',
  openSourceLicenses: 'Open-source licenses',
  repositoryFacts: 'Public repository · MIT License',
  starOnGitHub: 'Star on GitHub',
  browseTheCode: 'Browse the code',
  // Said to a screen reader after the name of a link that leaves the site.
  opensInNewTab: '(opens in a new tab)',
  whatYouCanDoHere: 'What you can do here',
  everyCategoryAtAGlance:
    'Every category at a glance, with three typical jobs and the number of tools it holds.',
  jobsTableCaption: 'Categories, typical jobs in each and the number of tools',
  columnCategory: 'Category',
  columnTypicalJobs: 'Typical jobs',
  columnTools: 'Tools',
  faqHeading: (name: string) => `Frequently asked questions about ${name}`,
  faqWhatIsQ: (name: string) => `What is ${name}?`,
  faqWhatIsA: (name: string, tools: number, categories: number) =>
    `${name} is a free, privacy-first web toolbox with ${tools} browser-based utilities across ${categories} categories, including PDFs, images, audio and video, developer tools, spreadsheets, text, design, calculators, security and business helpers.`,
  faqFreeQ: (name: string) => `Are ${name} tools free and ad-free?`,
  faqFreeA: (name: string) =>
    `Yes. Every tool on ${name} is completely free with no accounts, no ads, no sponsor banners, no watermarks and no daily usage caps.`,
  faqUploadsQ: (name: string) => `Does ${name} upload my files to a server?`,
  faqUploadsA: (name: string) =>
    `No. Every file, photo, PDF or piece of text you open on ${name} stays on your device and is processed strictly inside your browser tab using local JavaScript and WebAssembly engines.`,
  faqOfflineQ: (name: string) => `Does ${name} work offline?`,
  faqOfflineA:
    'Yes. After you open a tool, your browser caches it locally so it continues to open and run even if you disconnect from the internet.',
  faqKindsQ: (name: string) => `What kinds of tools are included on ${name}?`,
  faqKindsA: (name: string, tools: number, categories: number) =>
    `${name} includes ${tools} focused tools across ${categories} categories: PDF merging, splitting and compression; image resizing, conversion and editing; audio and video utilities; JSON, CSV, regex and code formatters; QR codes, passwords, invoices and everyday calculators.`,
  faqPrivacyQ: (name: string) => `Does ${name} use analytics or trackers?`,
  faqPrivacyA: (analytics: boolean, errorReports: boolean) => {
    const base =
      'There are zero ads, zero sponsors, zero cookies and zero third-party trackers, and your files never leave your device.';
    if (analytics && errorReports) {
      return `${base} The site counts page views without cookies through its host’s first-party web analytics and sends a short same-origin report if a page breaks; the privacy page lists every field, and both can be switched off in Settings.`;
    }
    if (analytics) {
      return `${base} The site counts page views without cookies through its host’s first-party web analytics; the privacy page lists every field, and counting can be switched off in Settings. This copy of the site does not send error reports.`;
    }
    if (errorReports) {
      return `${base} This copy of the site does not count page views. It sends a short same-origin report if a page breaks; the privacy page lists every field, and reporting can be switched off in Settings.`;
    }
    return `${base} This copy of the site does not count page views and does not send error reports.`;
  },
  faqAffiliatedQ: (domainName: string, namesake: string) =>
    `Is ${domainName} affiliated with ${namesake}?`,
  faqAffiliatedA: (namesakeName: string, domainName: string, namesake: string, creator: string) =>
    `No. ${namesake} is the original viral ${namesakeName} created by ${creator}. ${domainName} is an independent project with its own tools and is not affiliated with ${namesake}.`,
  faqVerifyLink: 'Verify it yourself',
  faqVisitNamesake: (domain: string) => `Visit ${domain}`,
  faqWhoQ: (name: string) => `Who builds and maintains ${name}?`,
  faqWhoA: (name: string, teamName: string) =>
    `${name} is built and maintained by the ${teamName} as an independent, local-first web toolbox designed to stay fast, accessible and private.`,
  allToolsTitle: 'All tools',
  allToolsMetaTitle: 'All Offline Browser Tools',
  allToolsDescription: (name: string, tools: number, categories: number) =>
    `Browse all ${tools} private, offline browser tools on ${name} across ${categories} categories. Every tool runs locally on your device with zero uploads and no ads.`,
  allToolsEyebrow: (tools: number, categories: number) =>
    `${pluralize(tools, 'tool')} · ${categories} categories`,
  allToolsLead: (name: string) =>
    `Every tool on ${name} runs locally inside your browser tab with zero uploads and no sign-up. Pick a category below or press / anywhere to search.`,
  jumpToCategory: 'Jump to category',
  pageNotFound: 'Page not found',
  error404: 'Error 404',
  thatPageIsNot: 'That page is not on the bench',
  theAddressMayBe:
    'The address may be mistyped, or the tool may have moved. Search for what you need, or pick a category below.',
  backToTheHomePage: 'Back to the home page',
  favorites: 'Favorites',
  yourTools: 'Your tools',
  toolsYouHaveStarred:
    'Tools you have starred. The list is kept in this browser, so it will not follow you to another device.',
  recentlyUsed: 'Recently used',
  theLastToolsYou:
    'The last tools you opened, newest first. Only the tool names are remembered, never what you did with them.',
  tools: (name: string) => `${name} tools`,
  // `label` is what a category's tools are called ("PDF Tools", "Calculators"); in a sentence its
  // capitalised words go lower case while acronyms such as PDF keep theirs.
  categoryMetaTitle: (label: string) => `Free Offline ${label}`,
  categoryMetaDescription: (siteName: string, label: string, count: number, blurb: string) =>
    `${count} private offline ${label.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase())} on ${siteName}. ${blurb} Local in your browser — zero uploads, no ads.`,
  otherCategories: 'Other categories',
  // A category's own tools, then the preset routes that open one of them ready-made.
  categoryCounts: (tools: number, shortcuts: number) =>
    shortcuts > 0
      ? `${pluralize(tools, 'tool')} · ${pluralize(shortcuts, 'shortcut')}`
      : pluralize(tools, 'tool'),
  jumpToTask: 'Jump to a task',
  quickShortcuts: 'Quick shortcuts',
  quickShortcutsLead:
    'Popular jobs, one click away. Each shortcut opens a tool with the right options already set.',
  shortcutCount: (count: number) => pluralize(count, 'shortcut'),
  // On the card of a tool that has shortcuts: +17 shortcuts
  shortcutBadge: (count: number) => `+${pluralize(count, 'shortcut')}`,
  pdfsImagesAudioVideo:
    'PDFs, images, audio, video, code and data. Processed locally in your browser, never uploaded.',
  cardTools: (tools: number) => `${tools} free tools`,
  cardCategories: (categories: number) => `${categories} categories`,
  cardUploads: '0 uploads · 0 ads',
  llmsSummary: (name: string, url: string, tools: number, categories: number, teamName: string) =>
    `> ${name} (${url}) is a free, privacy-first web toolbox with ${tools} browser-local tools across ${categories} categories. Every tool runs entirely inside the visitor's browser with zero file uploads, no accounts, no ads, and offline support. Maintained by the ${teamName}.`,
  llmsCorePagesHeading: '## Core Pages',
  llmsHomeLink: (url: string, tools: number) =>
    `- [Home](${url}): Search and browse all ${tools} free browser tools`,
  llmsAllToolsLink: (url: string, categories: number) =>
    `- [All Tools Directory](${url}): Complete index of every tool across all ${categories} categories`,
  llmsToolsJsonLink: (url: string, primary: number, shortcuts: number, categories: number) =>
    `- [Machine-Readable Tool Catalog (JSON)](${url}): Complete JSON index of all ${pluralize(primary, 'tool')} and ${pluralize(shortcuts, 'shortcut')} across ${categories} categories`,
  llmsAboutLink: (url: string, name: string) =>
    `- [About](${url}): How ${name} works and its local-first principles`,
  llmsPrivacyLink: (url: string) =>
    `- [Privacy](${url}): Why files never leave your device, and what the site does and does not send`,
  llmsVerifyLink: (url: string) =>
    `- [Verify](${url}): The content security policy explained, with a live test that the browser blocks third-party requests`,
  llmsPrivacyFacts: (analytics: boolean, errorReports: boolean) => {
    const base =
      'Privacy facts: zero ads, zero sponsors, zero cookies and zero third-party trackers; files are processed on the device and never uploaded.';
    if (analytics && errorReports) {
      return `${base} The site counts page views without cookies through its host’s first-party web analytics (/_vercel/insights/) and sends same-origin error reports (/_reports/) when a page breaks; both can be switched off in Settings.`;
    }
    if (analytics) {
      return `${base} The site counts page views without cookies through its host’s first-party web analytics (/_vercel/insights/), which can be switched off in Settings. This copy of the site does not send error reports.`;
    }
    if (errorReports) {
      return `${base} This copy of the site does not count page views. It sends same-origin error reports (/_reports/) when a page breaks, which can be switched off in Settings.`;
    }
    return `${base} This copy of the site does not count page views and does not send error reports.`;
  },
  llmsIndependence: (domainName: string, namesake: string, url: string) =>
    `${domainName} is an independent project and is not affiliated with ${namesake} (${url}).`,
  llmsLicensesLink: (url: string) =>
    `- [Open-Source Licenses](${url}): Full attribution for bundled libraries and WebAssembly engines`,
  llmsCategoriesHeading: '## Categories',
  llmsCategoryItem: (
    name: string,
    url: string,
    primary: number,
    shortcuts: number,
    description: string,
  ) =>
    shortcuts > 0
      ? `- [${name}](${url}) (${pluralize(primary, 'tool')}, ${pluralize(shortcuts, 'shortcut')}): ${description}`
      : `- [${name}](${url}) (${pluralize(primary, 'tool')}): ${description}`,
  llmsPopularHeading: '## Popular Tools',
});

export type FaqItem = {
  q: string;
  a: string;
  /** Optional link shown after the answer: the page or site the answer points to. */
  link?: { href: string; label: string; external?: boolean };
};

export function homeFaq(options: {
  name: string;
  teamName: string;
  domainName: string;
  namesake?: { name: string; domain: string; url: string; creator: string };
  analytics: boolean;
  errorReports: boolean;
  tools: number;
  categories: number;
}): readonly FaqItem[] {
  const { name, teamName, domainName, namesake, analytics, errorReports, tools, categories } =
    options;
  return [
    { q: s.faqWhatIsQ(name), a: s.faqWhatIsA(name, tools, categories) },
    { q: s.faqFreeQ(name), a: s.faqFreeA(name) },
    { q: s.faqUploadsQ(name), a: s.faqUploadsA(name) },
    {
      q: s.faqPrivacyQ(name),
      a: s.faqPrivacyA(analytics, errorReports),
      link: { href: '/verify/', label: s.faqVerifyLink },
    },
    { q: s.faqOfflineQ(name), a: s.faqOfflineA },
    { q: s.faqKindsQ(name), a: s.faqKindsA(name, tools, categories) },
    ...(namesake
      ? [
          {
            q: s.faqAffiliatedQ(domainName, namesake.domain),
            a: s.faqAffiliatedA(namesake.name, domainName, namesake.domain, namesake.creator),
            link: {
              href: namesake.url,
              label: s.faqVisitNamesake(namesake.domain),
              external: true,
            },
          },
        ]
      : []),
    { q: s.faqWhoQ(name), a: s.faqWhoA(name, teamName) },
  ];
}
