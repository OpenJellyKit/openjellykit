import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/serp-snippet-preview', {
  formTitle: 'Snippet',
  resultTitle: 'Preview',
  title: 'Title',
  titleDefault: 'Handmade Ceramic Mugs, Glazed in Small Batches | Clay & Kiln Studio',
  description: 'Description',
  descriptionDefault:
    'Wheel-thrown stoneware mugs in six glazes, each one dipped by hand. Dishwasher and microwave safe, made to order in about two weeks and shipped in plastic-free packaging.',
  url: 'Page address',
  titleWidth: 'Title width limit',
  descriptionWidth: 'Description width limit',
  widthHelp: 'A commonly used estimate. Change it if you work to a different figure.',
  px: 'px',
  ellipsis: ' ...',
  previewLabel: (title: string) => `Search result preview: ${title}`,
  noTitle: 'Enter a title to preview.',
  noMeasure: 'This browser cannot measure text, so the widths cannot be worked out.',
  titleStat: 'Title width',
  descriptionStat: 'Description width',
  ofLimit: (width: number, limit: number) => `${width} of ${limit} px`,
  chars: (count: number) => pluralize(count, 'character'),
  fits: 'The title and description fit within their limits.',
  cutSummary: 'Part of the snippet is likely to be cut off.',
  titleCut: (shown: number, total: number) =>
    `The title is likely to be cut off: about ${shown} of its ${pluralize(total, 'character')} fit.`,
  descriptionCut: (shown: number, total: number) =>
    `The description is likely to be cut off: about ${shown} of its ${pluralize(total, 'character')} fit.`,
  noDescription:
    'There is no description, so a search engine will choose text from the page to show here.',
  fontNote:
    'Widths are measured with Arial (or the closest font this device has) at 20 px for the title and 14 px for the description. Search engines change their layouts and may rewrite a title or description, so treat this as a guide.',
  example: 'example.com',
});
