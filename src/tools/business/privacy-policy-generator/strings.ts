import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/privacy-policy-generator', {
  // Questionnaire
  orgName: 'Business or site name',
  website: 'Website or app',
  contactEmail: 'Privacy contact email',
  address: 'Postal address',
  addressHelp: 'Optional. Required under the GDPR for most businesses.',
  effectiveDate: 'Effective date',
  effectiveDateHelp: 'Leave empty to use today’s date.',
  law: 'Written for',
  lawGeneral: 'General',
  lawGdpr: 'EU / UK GDPR',
  lawCcpa: 'California (CCPA)',
  lawBoth: 'GDPR and CCPA',
  collectContact: 'Contact details people send (forms, email)',
  collectAccount: 'Accounts (sign-up and login)',
  collectPayment: 'Payments and orders',
  collectUsage: 'Usage and device data (logs, analytics)',
  collectLocation: 'Precise location',
  collectMarketing: 'Newsletter or marketing email',
  cookies: 'Cookies',
  cookiesNone: 'None',
  cookiesEssential: 'Essential only',
  cookiesAnalytics: 'Essential and analytics',
  cookiesAdvertising: 'Including advertising',
  processorHosting: 'Uses a hosting provider',
  processorAnalytics: 'Uses an analytics provider',
  processorPayments: 'Uses a payment processor',
  processorEmail: 'Uses an email delivery service',
  namedProcessors: 'Named service providers',
  namedProcessorsHelp: 'Optional. One per line, such as “Northwind Hosting: website hosting”.',
  sellsData: 'Sells or shares data for advertising',
  internationalTransfers: 'Data may be processed in other countries',
  retentionMonths: 'Keep inactive data for',
  retentionHelp: '0 means “for as long as needed”, without a fixed period.',
  months: 'months',
  childrenAge: 'Not directed at children under',
  years: 'years',

  sampleOrg: 'Harbourline Studio',
  sampleWebsite: 'harbourline.example',
  sampleEmail: 'privacy@harbourline.example',

  // Page
  previewLabel: (name: string) => `Privacy policy for ${name}`,
  disclaimer:
    'This is a template, not legal advice. Read every section, change what does not match how you really handle data, and have it checked by someone qualified before you publish it.',
  needName: 'Enter your business or site name to fill in the policy.',
  badEmail: (value: string) =>
    `“${value}” does not look like an email address. People need a working address to reach you about their data.`,
  markdown: 'Markdown',
  plainText: 'Plain text',
  downloadHtml: 'Download as HTML',

  // Document
  docTitle: 'Privacy Policy',
  effective: (date: string) => `Effective date: ${date}`,
  yourBusiness: 'our business',

  hIntro: 'Who we are',
  intro: (org: string, site: string) =>
    `This policy explains how ${org} (“we”, “us”) collects, uses and protects personal information when you use ${site}. Personal information means anything that identifies you or could reasonably be linked to you.`,
  introController: (org: string) =>
    `${org} is the controller of the personal information described here: we decide why and how it is processed.`,
  siteFallback: 'our website and services',

  hCollect: 'Information we collect',
  collectLead: 'Depending on how you use our services, we collect:',
  itemContact:
    'Contact details you give us, such as your name, email address and the content of messages you send.',
  itemAccount:
    'Account details, such as your username, email address, password (stored in protected form) and account preferences.',
  itemPayment:
    'Order and payment details, such as what you bought, billing address and payment confirmation. Card details are handled by our payment processor; we do not store full card numbers.',
  itemUsage:
    'Usage and device data, such as pages visited, actions taken, browser type, device type, approximate location derived from your IP address and the date and time of each request.',
  itemLocation:
    'Precise location from your device, only when you allow it in your device or browser settings.',
  itemMarketing:
    'Your email address and subscription preferences if you sign up for our newsletter or marketing email.',
  collectNone:
    'We do not ask you for personal information. Our servers may briefly record technical data, such as your IP address, to deliver the site securely.',

  hUse: 'How we use information',
  useLead: 'We use personal information to:',
  useProvide: 'provide, operate and maintain our services;',
  useRespond: 'reply to your questions and requests;',
  useAccount: 'create and manage your account and keep it secure;',
  usePayment: 'process orders and payments, and keep records required by tax and accounting law;',
  useImprove: 'understand how our services are used so we can fix problems and improve them;',
  useLocation: 'offer features that depend on where you are;',
  useMarketing:
    'send newsletters or marketing email you have asked for, which you can stop at any time with the unsubscribe link;',
  useLegal: 'protect against fraud and abuse, and comply with the law.',

  hBases: 'Legal bases for processing',
  basesLead: 'Under the EU and UK General Data Protection Regulation, we rely on:',
  baseContract: 'contract: to provide the services you have asked for;',
  baseLegitimate:
    'legitimate interests: to run, secure and improve our services, where those interests are not overridden by your rights;',
  baseConsent:
    'consent: for marketing email, non-essential cookies and precise location, which you can withdraw at any time;',
  baseLegal: 'legal obligation: to keep records and respond to lawful requests.',

  hCookies: 'Cookies',
  cookiesNoneText: 'We do not use cookies or similar technologies to track you.',
  cookiesEssentialText:
    'We use only cookies that are strictly necessary for the site to work, such as keeping you signed in or remembering your choices. These cannot be switched off in our systems, but you can block them in your browser, and some parts of the site may then not work.',
  cookiesAnalyticsText:
    'We use cookies that are necessary for the site to work, and analytics cookies that help us understand how visitors use it.',
  cookiesAdvertisingText:
    'We use cookies that are necessary for the site to work, analytics cookies, and advertising cookies set by us or our partners to show ads that are more relevant to you and to measure their effect.',
  cookiesConsent:
    'Where the law requires it, we ask for your consent before setting any cookie that is not strictly necessary, and you can change your choice at any time.',
  cookiesBrowser: 'You can also delete or block cookies in your browser settings.',

  hProcessors: 'Service providers',
  processorsLead:
    'We share personal information with service providers who process it on our behalf and under our instructions, bound by contracts that require them to protect it:',
  procHosting: 'hosting and infrastructure providers, to store and serve our services;',
  procAnalytics: 'analytics providers, to measure how our services are used;',
  procPayments: 'payment processors, to take payments securely;',
  procEmail: 'email delivery services, to send messages you have asked for.',
  processorsNamed: 'The providers we currently use include:',
  processorsNone: 'We do not use outside service providers to process personal information.',

  hSharing: 'Sharing and selling',
  sharingNoSell:
    'We do not sell your personal information, and we do not share it for cross-context behavioural advertising.',
  sharingSell:
    'We share some personal information, such as cookie identifiers and usage data, with advertising partners, which California law may treat as “selling” or “sharing”. You can opt out at any time by contacting us.',
  sharingLegal:
    'We may also disclose information when the law requires it, to protect our rights or the safety of others, or as part of a merger, sale or restructuring of our business.',

  hTransfers: 'International transfers',
  transfers:
    'Our service providers may process personal information in countries other than yours, whose data protection laws may differ. Where the law requires it, we protect such transfers with safeguards such as the European Commission’s standard contractual clauses.',

  hRetention: 'How long we keep information',
  retentionNeeded:
    'We keep personal information only for as long as we need it for the purposes in this policy, then delete or anonymise it. Records we must keep by law, such as invoices, are kept for the period the law sets.',
  retentionFixed: (months: number) =>
    `We keep personal information only for as long as we need it for the purposes in this policy. Information linked to an inactive account or enquiry is deleted or anonymised after ${months} ${months === 1 ? 'month' : 'months'}, except records we must keep by law, such as invoices, which are kept for the period the law sets.`,

  hRights: 'Your rights',
  rightsGeneral:
    'You can ask us for a copy of the personal information we hold about you, ask us to correct or delete it, and unsubscribe from marketing at any time.',
  rightsGdpr:
    'If you are in the European Economic Area or the United Kingdom, you have the right to access, correct, delete, restrict or object to the processing of your personal information, to receive it in a portable form, and to withdraw consent at any time without affecting earlier processing. You may also complain to your local data protection authority.',
  rightsCcpa:
    'If you are a California resident, you have the right to know what personal information we collect, use and disclose, to have it deleted or corrected, to opt out of its sale or sharing, and not to be treated differently for using these rights.',
  rightsHow: (email: string) =>
    `To use any of these rights, email ${email}. We may need to confirm your identity before acting on a request, and we will reply within the time the law allows.`,
  rightsHowNoEmail:
    'To use any of these rights, contact us using the details below. We may need to confirm your identity before acting on a request.',

  hChildren: 'Children',
  children: (age: number) =>
    `Our services are not directed at children under ${age}, and we do not knowingly collect their personal information. If you believe a child has given us personal information, contact us and we will delete it.`,

  hSecurity: 'Security',
  security:
    'We use technical and organisational measures, such as encryption in transit and limited access, to protect personal information. No method of transmission or storage is completely secure, so we cannot guarantee absolute security.',

  hChanges: 'Changes to this policy',
  changes:
    'We may update this policy from time to time. When we do, we will change the effective date at the top, and tell you directly if the changes are significant.',

  hContact: 'Contact us',
  contactLead: (org: string) =>
    `For questions about this policy or your personal information, contact ${org}:`,
  contactEmailLine: (email: string) => `Email: ${email}`,
  contactAddressLine: (address: string) => `Post: ${address}`,
  contactWebsiteLine: (site: string) => `Website: ${site}`,
});
