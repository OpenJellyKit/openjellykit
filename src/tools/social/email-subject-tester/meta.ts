import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'email-subject-tester',
  category: 'social',
  title: 'Email Subject Line Tester',
  description:
    'Check an email subject line for length, phone truncation, shouty capitals, spammy phrases and emoji, and preview it with its preheader.',
  intro:
    'Before a newsletter or campaign goes out, paste the subject line and see roughly where a phone inbox cuts it off, how it reads beside the preview text, and what might make readers or filters wary: words in capitals, runs of exclamation marks, a fake "Re:" prefix, repeated currency signs, a merge tag that may not fill in, and phrases common in promotions and scams.\n\nPaste several subject lines, one per line, to compare them side by side before an A/B test. The checks are rules of thumb, not a prediction of delivery: filters care far more about who sends an email than about the words in its subject, and the report says so.',
  keywords: [
    'subject line checker',
    'spam words',
    'spam trigger words',
    'preheader',
    'preview text',
    'newsletter subject',
    'email marketing',
    'open rate',
    'subject length',
    'a/b test subject',
    'inbox preview',
  ],
  related: [
    'social/social-character-counter',
    'social/caption-formatter',
    'text/word-counter',
    'text/case-converter',
  ],
  howItWorks: [
    'Characters are counted as people see them, so an emoji or an accented letter counts once. The inbox preview cuts the subject at about 38 characters for a phone and the subject with its preview text at about 100 for a desktop row; real apps vary with font and screen.',
    'Phrases are matched as whole words against two lists written for this tool: wording that is normal in offers but adds up, and wording far more common in scams and phishing. A match is reported in your own spelling.',
    'Words of three or more letters written entirely in capitals are listed, so short acronyms such as UK or EU are left alone. A subject entirely in capitals is flagged on its own.',
    'Several lines are compared in a table, with a full report for the first ten. Up to 100 lines are read at once.',
  ],
  faq: [
    {
      q: 'Will this tell me if my email lands in spam?',
      a: 'No tool can from the subject alone. Filters weigh the sending domain’s reputation, authentication (SPF, DKIM and DMARC), and how readers treated your earlier emails much more heavily. These checks catch habits that make a subject look careless or pushy.',
    },
    {
      q: 'How long should a subject line be?',
      a: 'Short enough that the point survives the cut. On a phone held upright, inboxes usually show about 35 to 40 characters, so put the words that matter first. Over about 70 characters, desktop inboxes usually cut it too.',
    },
    {
      q: 'Are emoji a bad idea?',
      a: 'Not in themselves. One or two can help a subject stand out, but some apps show them as boxes and screen readers read out their names, so the subject should still make sense without them.',
    },
    {
      q: 'Is my text sent anywhere?',
      a: 'No. The checks run in this browser tab and nothing is uploaded or stored.',
    },
  ],
  limits: { maxTextBytes: 100 * 1024 },
});
