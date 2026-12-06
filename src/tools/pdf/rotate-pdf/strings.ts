import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/rotate-pdf', {
  angle: 'Turn',
  right: '90° clockwise',
  half: '180°',
  left: '90° anticlockwise',
  select: 'Pages',
  all: 'All',
  list: 'Typed list',
  odd: 'Odd',
  even: 'Even',
  pageList: 'Page list',
  pageListHelp: 'Commas between groups, such as 1, 4-6, 10-. The word last works too.',
  action: 'Rotate',
  zipName: 'rotated-pdfs.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  rotating: 'Rotating pages',
  pageCount: (count: number) => pluralize(count, 'page'),
  suffix: 'rotated',
});
