import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'outlook-msg-viewer',
  category: 'files',
  title: 'Outlook MSG Viewer and Attachment Saver',
  description:
    'Open Outlook .msg files to read the sender, recipients, date and body and save the attachments, with remote images and trackers blocked.',
  intro:
    'Read a .msg message file without a mail program. Drop one to see who sent it, to whom and when, its text, the internet headers it arrived with, and the files attached to it.\n\nThe plain text comes first. In the formatted version, scripts, styling, forms and anything that would be fetched from another server are taken out before it is drawn, including the tiny tracking pixels that report when a message is opened, and the page counts what it took out. Each link is listed with its real destination and marked when its wording points somewhere else. Nothing is saved until you ask: one attachment at a time or all of them in a ZIP, under names made safe for your disk. A message attached to the message is saved as a .msg file you can open here in turn.',
  keywords: [
    'open msg file',
    'msg viewer',
    'outlook msg',
    'msg file reader',
    'msg attachments',
    'save msg attachments',
    'msg tracking pixel',
    'msg internet headers',
    'msg email file',
    'vnd.ms-outlook',
  ],
  related: [
    'files/eml-viewer',
    'security/email-header-analyzer',
    'files/zip-extractor',
    'files/file-inspector',
    'files/ics-calendar-tool',
    'files/vcf-contacts-converter',
  ],
  howItWorks: [
    'The file is read in a background worker. A .msg file is a compound file, a small file system of its own; the message’s properties, recipients and attachments are read from its streams.',
    'Text stored in an older code page is decoded with the code page the message names, and the internet headers it arrived with are decoded as an email program would.',
    'For the formatted view, the HTML is parsed without running or loading anything, every reference outside the file is removed, images the message carries are shown from its own bytes, and the result is sanitised again before it is displayed.',
    'Attachment names are cut to their last part, cleaned of control and invisible characters, kept clear of reserved names and made distinct, so a hostile name cannot choose where a file is saved.',
  ],
  faq: [
    {
      q: 'Will the sender learn that I opened the message?',
      a: 'No. Remote pictures, tracking pixels, web fonts, stylesheets and embedded frames are stripped before the formatted view is drawn, so no server is contacted. A link is followed only when you pick it, and it opens in a new tab.',
    },
    {
      q: 'Why do I see headers and attachments but no text?',
      a: 'Some messages keep their text only as rich text (RTF). This tool does not convert RTF, and says so when a message has nothing else; the sender, recipients, date and attachments are still shown.',
    },
    {
      q: 'What is the largest .msg file it reads?',
      a: '100 MB. A .msg file is read whole, attachments included, so the limit covers everything in it.',
    },
    {
      q: 'Why does a saved attachment have a different name?',
      a: 'The sender chose the name. One with folders in it, hidden or control characters, a name reserved for devices such as CON or NUL, or a name used twice is changed so it saves safely, and the original is shown next to it.',
    },
    {
      q: 'Can I open an .eml or .mbox file here?',
      a: 'Not on this page, which takes .msg files only. Saved emails (.eml) and whole mailboxes (.mbox) open in the email viewer linked below, which reads .msg files too. A .msg file is read by what it holds, so one that is really a saved email still opens here.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.ms-outlook'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Open Outlook message',
    intent: 'inspect',
    relevance: 95,
    bestFor: ['application/vnd.ms-outlook'],
  },
  produces: { kinds: ['*'] },
  preset: { of: 'files/eml-viewer', values: { source: 'outlook' } },
});
