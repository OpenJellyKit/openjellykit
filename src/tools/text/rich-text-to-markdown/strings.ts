import { plural } from '@/lib/strings';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/rich-text-to-markdown', {
  headingStyle: 'Headings',
  atx: '# Hash',
  setext: 'Underline',
  headingHelp: 'Underlined headings exist only for levels 1 and 2; deeper levels always use #.',
  bullet: 'Bullet',
  images: 'Pictures',
  keepImages: 'Keep',
  dropImages: 'Leave out',
  gfm: 'GitHub Flavored Markdown',
  gfmHelp: 'Pipe tables and ~~strikethrough~~. Off keeps tables as HTML.',
  pasteTitle: 'Paste here',
  pasteLabel: 'Pasted content',
  pastePlaceholder:
    'Copy from Word, Google Docs, a web page or an e-mail, click here and paste (Ctrl+V or ⌘V). The formatting is read from the clipboard.',
  outputTitle: 'Markdown',
  outputLabel: 'Markdown',
  loadSample: 'Load a sample',
  clear: 'Clear',
  formatted: 'Pasted with formatting',
  plainSource: 'Plain text, no formatting',
  emptyTitle: 'Nothing pasted yet',
  emptyText: 'Paste formatted content into the box to see it as Markdown.',
  converting: 'Converting',
  plainOnly:
    'This is plain text, with no formatting to keep. To keep headings, lists, links and tables, copy from the document itself and paste it here.',
  edited:
    'You edited the pasted text, so it is now converted as plain text. Paste again to bring the formatting back.',
  removed:
    'Some content that is not text was left out: scripts, forms, frames or embedded objects.',
  localImages: (count: number) =>
    plural(count, {
      one: '1 picture was left out because it points to a file on the computer it was copied from. Save the picture separately and add it to the Markdown yourself.',
      other: `${count} pictures were left out because they point to files on the computer they were copied from. Save the pictures separately and add them to the Markdown yourself.`,
    }),
  sampleText:
    'Quarterly garden club update\nThe spring seed swap raised more than we expected, and the new compost bays are finished.\nWhat happens next\nOrder the raised-bed timber\nBook the hall for the autumn show\nConfirm the judges\nDivide the seed packets\nItem\tOwner\tDue\nTimber order\tPriya\t12 May\nHall booking\tTom\t30 May\nMinutes from the last meeting are on the club website.',
  sampleHtml:
    '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-sample"><h1 dir="ltr"><span style="font-size:20pt;font-weight:400;">Quarterly garden club update</span></h1><p dir="ltr"><span style="font-weight:400;">The spring seed swap raised </span><span style="font-weight:700;">more than we expected</span><span style="font-weight:400;">, and the new compost bays are </span><span style="font-style:italic;">finished</span><span style="font-weight:400;">.</span></p><h2 dir="ltr"><span style="font-weight:400;">What happens next</span></h2><ol><li dir="ltr"><p dir="ltr"><span>Order the raised-bed timber</span></p></li><li dir="ltr"><p dir="ltr"><span>Book the hall for the autumn show</span></p><ul><li dir="ltr"><p dir="ltr"><span>Confirm the judges</span></p></li><li dir="ltr"><p dir="ltr"><span style="text-decoration:line-through;">Divide the seed packets</span></p></li></ul></li></ol><div dir="ltr"><table><tbody><tr><td><p dir="ltr"><span style="font-weight:700;">Item</span></p></td><td><p dir="ltr"><span style="font-weight:700;">Owner</span></p></td><td><p dir="ltr"><span style="font-weight:700;">Due</span></p></td></tr><tr><td><p dir="ltr"><span>Timber order</span></p></td><td><p dir="ltr"><span>Priya</span></p></td><td><p dir="ltr"><span>12 May</span></p></td></tr><tr><td><p dir="ltr"><span>Hall booking</span></p></td><td><p dir="ltr"><span>Tom</span></p></td><td><p dir="ltr"><span>30 May</span></p></td></tr></tbody></table></div><p dir="ltr"><span>Minutes from the last meeting are on the </span><a href="https://www.google.com/url?q=https://example.org/garden-club&amp;sa=D"><span style="text-decoration:underline;">club website</span></a><span>.</span></p></b><br class="Apple-interchange-newline">',
});
