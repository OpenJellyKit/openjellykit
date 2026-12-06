import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'eml-viewer',
  category: 'files',
  title: 'Email Viewer for EML and MBOX Files',
  description:
    'Open .eml messages and .mbox mailboxes to read the headers and body and save attachments, with remote images and trackers blocked.',
  intro:
    'Read a saved email without an email program. Drop an .eml file to see who sent it, to whom and when, its body and its attachments; drop an .mbox mailbox to list every message in it with date, sender and subject, filter the list and open any one. Outlook .msg files open here as well.\n\nThe plain-text body is shown first. The formatted version is cleaned before it is shown: scripts, styling, forms and anything that would load from another server, such as remote images and the tiny tracking pixels senders use to learn that a message was opened, are removed, and the tool says how many. Every link is listed with where it really goes, and flagged when its text names a different address. Attachments are saved only when you choose them, one at a time or together as a ZIP, under names made safe to save.',
  keywords: [
    'open eml file',
    'mbox reader',
    'read email file',
    'email attachments',
    'extract attachments',
    'tracking pixel',
    'email headers',
    'mailbox export',
    'saved email',
    'message rfc822',
  ],
  related: [
    'files/outlook-msg-viewer',
    'security/email-header-analyzer',
    'files/ics-calendar-tool',
    'files/vcf-contacts-converter',
    'files/zip-extractor',
    'files/file-inspector',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file is read in a background worker. A message is parsed with its MIME structure, encoded headers and character set; a mailbox is split at its “From ” separator lines 8 MB at a time, so only its headers are kept in memory.',
    'Opening a message from a mailbox reads just that message from the file and undoes the mailbox’s “>From ” quoting.',
    'For the formatted view, the HTML is parsed without running or loading anything, every reference outside the file is removed, images the message carries are shown from its own bytes, and the result is sanitised again before it is displayed.',
    'Attachment names are cut to their last part, cleaned of control and invisible characters, kept clear of reserved names and made distinct, so a hostile name cannot choose where a file is saved.',
  ],
  faq: [
    {
      q: 'Can opening a message here tell the sender I read it?',
      a: 'No. Remote images, tracking pixels, web fonts, stylesheets and embedded frames are removed before the formatted view is shown, so nothing is requested from the sender’s servers or anyone else’s. Links are only followed if you choose one, and then in a new tab.',
    },
    {
      q: 'How large a file can it open?',
      a: 'Mailboxes up to 2 GB, with up to 100,000 messages, because a mailbox is read in pieces. A single message, or one message of a mailbox, can be up to 100 MB.',
    },
    {
      q: 'Why does the formatted view look plainer than in my email program?',
      a: 'The message’s own styling is left out on purpose, because style sheets can load files from other servers and hide text. Text, headings, lists, tables, links and the images carried inside the message are kept.',
    },
    {
      q: 'Why was an attachment renamed?',
      a: 'Names in an email are written by the sender. A name with folders in it, invisible or control characters, a device name such as CON or NUL, or a name used twice is changed so it saves safely; the name from the message is shown beside it.',
    },
    {
      q: 'Does the file name decide how a file is read?',
      a: 'No. The tool looks at what the file holds, so a message saved with the wrong extension still opens as what it really is, and a file that is not a message is refused in words.',
    },
  ],
  accepts: {
    kinds: ['message/rfc822', 'application/mbox', 'application/vnd.ms-outlook'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Open email',
    intent: 'inspect',
    relevance: 95,
    bestFor: ['message/rfc822', 'application/mbox', 'application/vnd.ms-outlook'],
  },
  produces: { kinds: ['*'] },
  limits: { maxInputBytes: 2 * 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
