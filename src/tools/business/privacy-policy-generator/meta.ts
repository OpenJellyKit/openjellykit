import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'privacy-policy-generator',
  category: 'business',
  title: 'Privacy Policy Generator',
  description:
    'Answer a short questionnaire about the data you collect, your cookies and your providers, and get a privacy policy draft to edit.',
  intro:
    'Tick what your website or app actually does: contact forms, accounts, payments, analytics, location, a newsletter. Choose your cookies and the kinds of service providers you rely on, and whether the policy should cover the EU and UK GDPR, California’s CCPA or both. The tool assembles a structured draft from those answers, with sections on what you collect, why, who processes it, how long you keep it and what rights people have.\n\nIt is a template, not legal advice. Read every line, change what does not match how you really handle data, and have it checked before you publish. Copy it as Markdown or plain text, or download it as an HTML page.',
  keywords: [
    'privacy notice',
    'gdpr policy',
    'ccpa policy',
    'cookie policy',
    'website policy',
    'data protection',
    'policy template',
    'app privacy',
  ],
  related: [
    'business/nda-generator',
    'business/email-signature-generator',
    'business/invoice-generator',
    'text/word-counter',
  ],
  howItWorks: [
    'Each answer adds or removes whole passages: ticking payments adds payment details to what you collect, a reason for collecting them and a note that card numbers stay with your payment processor.',
    'Choosing GDPR adds a section on legal bases and the rights of people in the EU and UK; choosing CCPA adds California rights and a statement on selling and sharing data. Consent appears as a legal basis only when something you ticked needs it.',
    'The policy is numbered and written in plain sentences. Markdown and plain-text versions are ready to copy, and the HTML download is a bare page you can restyle.',
    'Names and addresses you type are escaped in the Markdown and HTML versions, so they show as written.',
  ],
  faq: [
    {
      q: 'Is this policy legally sufficient?',
      a: 'Not on its own. It is a starting point built from common clauses, and it can only reflect what you tell it. Your obligations depend on where you and your users are and on what you do with data, so have the final text reviewed by someone qualified.',
    },
    {
      q: 'Does it cover cookie banners?',
      a: 'It describes the cookies you use and says consent is asked for where the law requires it. It does not create a consent banner; that is part of your website.',
    },
    {
      q: 'Are my answers saved or sent anywhere?',
      a: 'No. The policy is assembled in this page from your answers, which are not stored or put in the address bar. Copy or download the result before you leave.',
    },
  ],
  produces: { kinds: ['text/markdown', 'text/plain', 'text/html'] },
});
