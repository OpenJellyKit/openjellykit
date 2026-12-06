import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows beyond what the page grid says for itself. */
export const s = defineStrings('pdf/remove-blank-pdf-pages', {
  emptyTitle: 'Drop a PDF to find its blank pages',
  emptyHint: 'Each page is measured for ink. You review the picks before anything is saved.',

  threshold: 'Ink allowed on a blank page',
  percent: '%',
  thresholdHelp:
    'A page counts as blank when no more than this share of it is marked. Raise it for scanner specks; lower it to keep pages that carry only a page number. Moving it marks the pages again.',

  checkTitle: 'Blank page check',
  measuring: (done: number, total: number) => `Measuring page ${done} of ${total}`,
  waiting: 'Opening the PDF',
  cancel: 'Stop',
  checkAgain: 'Check the pages again',
  stopped: (done: number, total: number) =>
    `Stopped after ${done} of ${pluralize(total, 'page')}. Nothing is marked until a check finishes.`,

  marked: (count: number, total: number) =>
    `${pluralize(count, 'page')} of ${total} marked as blank. They are struck through in the grid below; switch one off here, or tap it there, to keep it.`,
  noneBlank: (total: number) =>
    `No page of ${pluralize(total, 'page')} looks blank at this setting, so there is nothing to remove.`,
  allKept:
    'Every page is kept. Switch pages on in the list, or tap them in the grid, to remove them.',
  allBlank: (total: number) =>
    `All ${pluralize(total, 'page')} look blank at this setting. A PDF needs at least one page: switch some off, or lower the setting.`,
  failedPages: (pages: string) =>
    `These pages could not be drawn, so they were not measured and are kept: ${pages}.`,

  noCanvas: 'This browser gave no canvas to draw the pages on. Try another browser.',
  reviewTitle: 'Pages to review',
  reviewHelp: 'Marked pages first, then the kept pages closest to blank.',
  removePage: (page: number, ink: string) => `Remove page ${page}, ink ${ink}`,
  removeDarkPage: (page: number) => `Remove page ${page}, dark background`,
  removeColouredPage: (page: number) => `Remove page ${page}, coloured background`,
  inkPercent: (value: string) => `${value} %`,
  underHundredth: 'under 0.01 %',
  moreRows: (count: number) => `${pluralize(count, 'more page')} not listed; use the grid.`,

  pageList: (first: string, more: number) => `${first} and ${more} more`,
  makePdf: 'Save without the marked pages',
  note: (count: number, total: number, pages: string) =>
    `Removes ${pluralize(count, 'page')} of ${total}: ${pages}.`,
  nothingMarked: 'No page is marked for removal.',
  nothingMarkedDetail: 'Switch on the pages to remove in the list, or tap them in the grid.',
  everythingMarked: 'Every page is marked for removal.',
  everythingMarkedDetail: 'A PDF needs at least one page. Keep at least one, then save again.',
  suffix: 'blank-pages-removed',
});
