import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/eml-viewer', {
  dropTitle: 'Drop an .eml, .mbox or .msg file here',
  dropHint: 'One message, a whole mailbox or an Outlook message. Nothing is uploaded.',
  outlookDropTitle: 'Drop an Outlook .msg file here',
  outlookDropHint: 'One .msg message with its attachments. Nothing is uploaded.',
  loadSample: 'Load a sample message',
  sampleName: 'sample-message.eml',
  outlookSampleName: 'sample-message.msg',
  source: 'Kind of file',
  sourceEmail: 'Email (.eml, .mbox)',
  sourceOutlook: 'Outlook (.msg)',
  clear: 'Close file',
  cancel: 'Cancel',
  reading: 'Reading the file…',
  readingMailbox: (percent: number) => `Finding the messages in the mailbox… ${percent}%`,
  openingMessage: 'Opening the message…',
  emptyTitle: 'No email open',
  emptyText:
    'Drop a saved email (.eml) to read it, or a mailbox (.mbox) to list its messages and open any of them. Outlook .msg files open as well. Remote images in a message are never loaded.',
  outlookEmptyText:
    'Drop an Outlook .msg file to read who sent it, to whom and when, its text, and to save its attachments. Remote images are never loaded.',
  opened: (subject: string) => `Opened “${subject}”.`,

  mailbox: 'Mailbox',
  messagesFound: (count: number) =>
    plural(count, {
      one: 'The mailbox holds 1 message.',
      other: `The mailbox holds ${formatNumber(count, 0)} messages.`,
    }),
  filter: 'Filter by sender or subject',
  filterPlaceholder: 'e.g. invoice',
  colDate: 'Date',
  colFrom: 'From',
  colSubject: 'Subject',
  colSize: 'Size',
  colAction: 'Open',
  open: 'Open',
  openMessage: (subject: string) => `Open message: ${subject}`,
  noSubject: '(no subject)',
  noSender: '(no sender)',
  noDate: '—',
  noMatches: 'No messages match that filter.',
  showMore: (count: number) => `Show ${formatNumber(count, 0)} more`,
  showingOf: (shown: number, total: number) =>
    `Showing ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} messages.`,
  pickMessage: 'Choose Open next to a message to read it here.',

  message: 'Message',
  from: 'From',
  sender: 'Sender',
  replyTo: 'Reply to',
  to: 'To',
  cc: 'Cc',
  bcc: 'Bcc',
  date: 'Date',
  messageId: 'Message ID',
  itemType: 'Outlook item type',
  asWritten: (text: string) => `As written: ${text}`,
  asRecorded: (text: string) => `As recorded: ${text}`,
  unreadableDate: 'Not a date the tool could read; shown as written.',
  incomplete:
    'This file ends before the message does, so part of it may be missing. What could be read is shown.',
  incompleteOutlook:
    'Part of this file is damaged, so an attachment could not be read and is not listed. Everything else is shown.',
  richTextOnly:
    'This message keeps its text only as rich text (RTF), which this tool does not convert. Its headers and attachments are shown.',

  body: 'Body',
  view: 'Show',
  plainText: 'Plain text',
  formatted: 'Formatted',
  noBody: 'This message has no text.',
  blockedImages: (count: number) =>
    plural(count, {
      one: '1 remote image was blocked. Nothing was loaded from outside this file.',
      other: `${formatNumber(count, 0)} remote images were blocked. Nothing was loaded from outside this file.`,
    }),
  trackingPixels: (count: number) =>
    plural(count, {
      one: '1 of them is a tiny or hidden image of the kind senders use to see when a message is opened.',
      other: `${formatNumber(count, 0)} of them are tiny or hidden images of the kind senders use to see when a message is opened.`,
    }),
  blockedStyles: (count: number) =>
    plural(count, {
      one: 'Styling that would have loaded 1 outside file was left out.',
      other: `Styling that would have loaded ${formatNumber(count, 0)} outside files was left out.`,
    }),
  blockedOther: (count: number) =>
    plural(count, {
      one: '1 embedded item (a form, frame, script or media) was removed.',
      other: `${formatNumber(count, 0)} embedded items (forms, frames, scripts or media) were removed.`,
    }),
  formattedNote:
    'Shown without scripts, styling or anything from outside the file. A link opens in a new tab only when you choose it.',

  links: (count: number) => `Links (${formatNumber(count, 0)})`,
  colLinkText: 'Text',
  colLinkTarget: 'Goes to',
  noLinkText: '(no text)',
  mismatch: 'Warning: the text shows a different address',
  mismatchedLinks: (count: number) =>
    plural(count, {
      one: '1 link shows one address but opens another. It is marked in the list of links below: check where a link goes before you follow it.',
      other: `${formatNumber(count, 0)} links show one address but open another. They are marked in the list of links below: check where a link goes before you follow it.`,
    }),
  linksCapped: (shown: number, total: number) =>
    `Showing the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} links.`,

  attachments: (count: number) => `Attachments (${formatNumber(count, 0)})`,
  noAttachments: 'This message has no attachments.',
  inlineImages: (count: number) => `Images in the message (${formatNumber(count, 0)})`,
  downloadAll: 'Download all as ZIP',
  zipName: (name: string) => `${name}-attachments.zip`,
  fileFacts: (type: string, bytes: number) => `${type} · ${formatBytes(bytes)}`,
  renamed: (original: string) => `Named “${original}” in the message; renamed to be safe to save.`,
  attachedMessage: 'An email attached to this one. Save it, then open it here to read it.',
  attachedOutlookMessage:
    'An Outlook message attached to this one. Save it, then open it here to read it.',
  copyHeaders: 'Copy headers',
  allHeaders: (count: number) => `All headers (${pluralize(count, 'line')})`,

  outlookSampleSubject: 'Budget review moved to Friday',
  outlookSampleFrom: 'Priya Raman',
  outlookSampleTo: 'Dan Okoro',
  outlookSampleCc: 'Finance desk',
  outlookSampleText:
    'Hi Dan,\r\n\r\nThe budget review is now on Friday at 14:00 in room 3B. I have attached the latest figures; the travel line is the one to look at.\r\n\r\nThanks,\r\nPriya',
  outlookSampleHtml:
    '<html><body><img src="https://mailer.example/header.png" alt="Quarterly update" width="600"><p>Hi Dan,</p><p>The budget review is now on <b>Friday at 14:00</b> in room 3B. I have attached the latest figures; the travel line is the one to look at.</p><p><a href="https://intranet.example/rooms/3b">Room 3B on the floor plan</a></p><p>Thanks,<br>Priya</p><img src="https://mailer.example/open.gif?id=88" width="1" height="1" alt=""></body></html>',
  outlookSampleCsvName: 'q4-figures.csv',
  outlookSampleCsv:
    'line,planned,spent\r\ntravel,12000,14850\r\nsoftware,8000,7420\r\ntraining,5000,3100\r\n',

  sampleMessage: [
    'Return-Path: <mira@studio.example>',
    'From: Mira Okafor <mira@studio.example>',
    'To: Sam Reyes <sam@studio.example>',
    'Cc: Site team <team@studio.example>',
    'Subject: =?UTF-8?Q?Site_visit_on_Thursday_=E2=80=93_agenda_and_parking?=',
    'Date: Mon, 7 Dec 2026 16:40:12 +0000',
    'Message-ID: <visit-agenda-1207@studio.example>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="outer-7f3a"',
    '',
    '--outer-7f3a',
    'Content-Type: multipart/alternative; boundary="alt-19c2"',
    '',
    '--alt-19c2',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    'Hi Sam,',
    '',
    'Thursday is confirmed: we meet at the north gate at 9:30. The agenda is attac=',
    'hed, and the visitor car park is the one behind the caf=C3=A9.',
    '',
    'Directions: https://studio.example/visit',
    '',
    'Mira',
    '--alt-19c2',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<html><head><style>body{font-family:Georgia;background:url(https://newsletter.example/paper.jpg)}</style></head>',
    '<body><img src="https://newsletter.example/banner.png" alt="Studio news" width="600">',
    '<p>Hi Sam,</p>',
    '<p>Thursday is confirmed: we meet at the <b>north gate at 9:30</b>. The agenda is attached, and the visitor car park is the one behind the café.</p>',
    '<p><a href="https://studio.example/visit">Directions to the site</a></p>',
    '<p>Mira</p>',
    '<img src="https://track.example/o.gif?m=1207" width="1" height="1" alt="">',
    '</body></html>',
    '--alt-19c2--',
    '',
    '--outer-7f3a',
    'Content-Type: text/plain; charset=utf-8; name="agenda.txt"',
    'Content-Disposition: attachment; filename="agenda.txt"',
    '',
    '09:30  Meet at the north gate',
    '10:00  Walk the ground floor',
    '11:15  Questions over coffee',
    '--outer-7f3a--',
    '',
  ].join('\r\n'),
});
