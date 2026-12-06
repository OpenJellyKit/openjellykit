import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'suspicious-url-analyzer',
  category: 'security',
  title: 'Suspicious URL Analyzer',
  description:
    'Check a link for phishing signs such as lookalike letters, xn-- names, IP hosts, text before @ and shorteners, without ever opening it.',
  intro:
    'Paste a link from an email, a text message or a chat and see the warning signs in how it is written: letters from another alphabet that imitate a familiar name, an xn-- name and what it decodes to, a raw or disguised IP address, a user name placed before @, another site’s name in front of the real one, hidden direction-control characters, script and data links, link shorteners and more. Each sign is named, explained and marked high risk, caution, minor or note.\n\nThe link is read as text and never visited, resolved or made clickable. These are heuristics: a link with no warning signs is not proven safe, because this tool cannot know who runs a site or where a short link leads.',
  keywords: [
    'phishing link checker',
    'check link',
    'is this link safe',
    'fake website',
    'lookalike domain',
    'homograph',
    'punycode',
    'idn',
    'scam link',
    'url inspection',
    'link shortener',
    'ip address url',
  ],
  related: [
    'security/homoglyph-detector',
    'code/url-parser',
    'security/email-header-analyzer',
    'security/security-headers-analyzer',
  ],
  howItWorks: [
    'The text is read by the rules of the URL standard that browsers follow, after removing tabs and line breaks as a browser would. Nothing is fetched: no request, no DNS lookup, no preview.',
    'The scheme, the user name before @, the port and the host are examined. Numeric hosts are recognised in dotted, integer, hexadecimal, octal and shortened forms, and IPv6 addresses are recognised too.',
    'Each xn-- label is decoded and checked for letters from other alphabets drawn like Latin ones, and for alphabets mixed within one name. Hidden direction controls, zero-width characters and null bytes are counted and shown as ⟨U+…⟩.',
    'The site is estimated from the last parts of the name, without a public suffix list, to spot a familiar name used as a subdomain, long chains of subdomains, and other addresses inside the path or query.',
  ],
  faq: [
    {
      q: 'Does a clean result mean the link is safe?',
      a: 'No. These checks look only at how the link is written. A well-formed link can still lead to a harmful page, and this tool cannot know a site’s owner or reputation, or where a shortened link or a redirect ends up. If in doubt, go to the site by typing its address yourself.',
    },
    {
      q: 'Is the link opened or looked up?',
      a: 'No. The link is treated as text in this page. It is not visited, not resolved, not sent anywhere and not shown as a clickable link, so checking it cannot trigger anything.',
    },
    {
      q: 'Why are international names flagged?',
      a: 'Names in other alphabets are legitimate and are only noted. They are marked high risk when a letter from another alphabet imitates a Latin one, such as a Cyrillic а in place of a, or when alphabets are mixed within one name.',
    },
    {
      q: 'How does it know which part is the real site?',
      a: 'It estimates it from the last two parts of the host name, or three under names such as co.uk. It has no list of every domain suffix, so the estimate can be wrong for unusual suffixes. The host is always shown in full for you to read.',
    },
    {
      q: 'How long a link can it check?',
      a: 'Up to 512 KB of text. Links over 200 characters are flagged as long, and the address shown is cut to its first 300 characters.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Check for phishing signs',
    intent: 'inspect',
    relevance: 50,
    text: ['url'],
  },
  limits: { maxTextBytes: 512 * 1024 },
});
