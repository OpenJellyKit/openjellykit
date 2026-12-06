import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'email-header-analyzer',
  category: 'security',
  title: 'Email Header Analyzer',
  description:
    'Trace an email’s path from server to server, with the delay at each hop and the SPF, DKIM and DMARC results recorded on arrival.',
  intro:
    'Paste the full headers of a message, or open a saved .eml file, to see where it really came from. The Received lines are put in order from the sending server to your inbox, with the time each server took, and the authentication results your provider recorded show whether SPF, DKIM and DMARC passed.\n\nUse it to find out why a message arrived late, to check whether a suspicious email truly came from the domain it claims, or to spot a Reply-To that sends your answer somewhere else. The headers are read in your browser and never uploaded.',
  keywords: [
    'email headers',
    'received headers',
    'spf check',
    'dkim check',
    'dmarc check',
    'phishing',
    'email trace',
    'mail delay',
    'eml viewer',
    'message source',
    'show original',
  ],
  related: [
    'security/suspicious-url-analyzer',
    'security/homoglyph-detector',
    'security/security-headers-analyzer',
    'code/url-parser',
  ],
  howItWorks: [
    'Only the header block is read: everything before the first blank line, with folded lines joined. From a file, only the first megabyte is read, because headers always come first.',
    'Every server that handles a message adds a Received line at the top, so the list is reversed to show the oldest hop first. Dates are parsed by hand in every RFC 5322 form, and each hop’s delay is the time since the hop before it, or since the Date header for the first.',
    'SPF, DKIM and DMARC are taken from the topmost Authentication-Results header, the one your own provider added, falling back to Received-SPF and ARC results. Every result found is listed with the server that recorded it.',
    'The From, Reply-To and Return-Path domains are compared, and encoded subjects and names (=?UTF-8?…?=) are decoded for display.',
  ],
  faq: [
    {
      q: 'Where do I find the full headers?',
      a: 'In Gmail, open the message, choose the three-dot menu and “Show original”. In Outlook, open the message and choose View, then “View message source” or “Message details”. In Apple Mail, choose View, Message, “Raw Source”. Copy everything from the top to the first blank line, or save the message as an .eml file.',
    },
    {
      q: 'Does this check the DKIM signature itself?',
      a: 'No. Verifying a signature needs the sender’s public key from DNS, and this tool makes no network requests. It shows the verdicts your mail provider recorded when the message arrived, which is what matters for that copy of the message.',
    },
    {
      q: 'Can headers be faked?',
      a: 'Anything a sender writes can be. The lines your provider added, at the top, are trustworthy; Received and Authentication-Results lines lower down came from servers the sender may control. That is why the verdict comes from the topmost result.',
    },
    {
      q: 'Why does a hop show a negative delay?',
      a: 'Each server stamps the time from its own clock. When two clocks disagree by more than the real transfer time, the later hop seems to arrive first. The tool flags this so you do not read it as a real delay.',
    },
  ],
  accepts: {
    kinds: ['message/rfc822'],
    maxFiles: 1,
    action: 'Trace delivery',
    intent: 'inspect',
    relevance: 50,
    text: ['emailHeaders'],
  },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxTextBytes: 5 * 1024 * 1024 },
});
