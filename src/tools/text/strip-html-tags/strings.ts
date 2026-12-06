import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/strip-html-tags', {
  keepBreaks: 'Keep line breaks',
  keepBreaksHelp: 'Paragraphs, headings, list items and <br> start new lines. Off gives one line.',
  keepLinks: 'Show link addresses',
  keepLinksHelp: 'Writes the address in brackets after the link text.',
  inputLabel: 'HTML',
  inputPlaceholder: 'Paste HTML source, such as a saved page or an email template',
  outputLabel: 'Plain text',
  sample:
    '<!doctype html>\n<html><head><title>Spring update</title><style>p { color: teal; }</style></head>\n<body>\n  <h1>Spring update</h1>\n  <p>Our <strong>new opening hours</strong> start on 1&nbsp;April.<br>Weekends: 10:00&ndash;16:00.</p>\n  <ul>\n    <li>Workshop bookings are <a href="https://example.com/book">open now</a></li>\n    <li>Caf&eacute; menu &amp; prices updated</li>\n  </ul>\n  <script>trackVisit();</script>\n  <table><tr><th>Day</th><th>Hours</th></tr><tr><td>Mon</td><td>Closed</td></tr></table>\n</body></html>',
  noParser: 'This browser cannot read HTML here. Try an up-to-date browser.',
});
