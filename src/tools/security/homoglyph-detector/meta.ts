import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'homoglyph-detector',
  category: 'security',
  title: 'Homoglyph and Lookalike Character Detector',
  description:
    'Find lookalike letters from other alphabets, hidden characters and mixed scripts in a domain name, link, username or any text.',
  intro:
    'A Cyrillic “а” looks exactly like a Latin “a”, so аррӏе.com can pass for a famous address while leading somewhere else entirely. Paste a suspicious link, a domain, a username or a message here to see every character that is not what it seems.\n\nThe tool marks letters borrowed from other alphabets, words that mix scripts, styled letters such as fullwidth or mathematical ones, invisible characters like zero-width spaces, and the direction controls used to disguise text. For a domain it shows the Punycode form your browser actually sends and the name it imitates. Everything is checked on this page.',
  keywords: [
    'homograph attack',
    'idn spoofing',
    'confusable characters',
    'punycode',
    'mixed script',
    'zero width space',
    'invisible characters',
    'phishing domain',
    'unicode spoofing',
    'trojan source',
    'cyrillic letters',
  ],
  related: [
    'security/suspicious-url-analyzer',
    'code/unicode-code-points',
    'code/url-parser',
    'text/character-counter',
    'security/hash-identifier',
  ],
  howItWorks: [
    'Each character is assigned to its script (Latin, Cyrillic, Greek and so on). A word that mixes scripts is reported, except for combinations that are normal, such as Japanese kanji with kana.',
    'Letters from other alphabets that look like Latin ones are matched against a built-in table of the most commonly abused lookalikes. A word made only of such letters next to Latin text is reported as a lookalike word.',
    'Fullwidth, mathematical and other styled letters are found by Unicode normalisation (NFKC); zero-width characters, direction controls, blank fillers and unusual spaces are listed by code point.',
    'If you paste a single link or domain, its labels are converted to and from Punycode, and the plain name it imitates is shown when lookalikes are found.',
  ],
  faq: [
    {
      q: 'Is every non-Latin character a warning?',
      a: 'No. Genuine Russian, Greek, Chinese or other text in one script is not flagged. Only words that mix scripts, words built entirely from Latin lookalikes in Latin surroundings, hidden characters and styled letters are reported.',
    },
    {
      q: 'Does it know every confusable character in Unicode?',
      a: 'No. Its table covers the lookalikes most often seen in spoofed names (Cyrillic, Greek, Armenian, Cherokee, Lisu and a few Latin letters), and normalisation catches styled letters. How alike two characters look also depends on the font.',
    },
    {
      q: 'How big a text can I check?',
      a: 'Up to 256 KB of text. The marked copy shows the first 3,000 characters and the table lists the first 200 findings, while the counts cover everything.',
    },
    {
      q: 'Does it visit the domain?',
      a: 'No. The check is done on the characters alone, on this page. Nothing is looked up or sent.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Check for lookalike characters',
    intent: 'inspect',
    relevance: 45,
    text: ['idnDomain', 'url'],
  },
  limits: { maxTextBytes: 256 * 1024 },
});
