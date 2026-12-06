import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** What the accessible name of one page in the grid is built from. */
export type PageNameParts = {
  /** The number shown under the page, when it has one. */
  number?: number;
  /** How many pages that number counts up to. */
  total: number;
  /** The page's number in its own file, when it is worth saying. */
  was?: number;
  /** The name of the file it came from, when there are several, and the letter it goes by. */
  file?: string;
  letter?: string;
  blank: boolean;
  removed: boolean;
  /** Clockwise turn added here: 0, 90, 180 or 270. */
  rotation: number;
  /** Set when a new part starts at this page. */
  part?: number;
  /** The thumbnail could not be drawn. */
  failed: boolean;
  /** Picked up with the keyboard and on the move. */
  carried: boolean;
};

/** What the line under a page is built from. */
export type CaptionParts = {
  number?: number;
  was?: number;
  /** The letter of the file it came from, when there are several. */
  letter?: string;
  blank: boolean;
};

/** Which keys the grid answers to, for the help text. */
export type KeyHelp = {
  mark: boolean;
  reorder: boolean;
  remove: boolean;
  rotate: boolean;
};

/** The words of the PDF page grid in src/ui/pdf-pages/. */
export const s = defineStrings('ui/pdf-pages', {
  gridLabel: 'Pages',
  gridLabelMark: 'Pages. Select the ones to delete.',
  /*
   * A page's name contains, word for word, the line shown under it (`caption`),
   * so someone who speaks to their computer can say what they see.
   */
  pageName: (page: PageNameParts) => {
    const origin = page.blank
      ? 'blank'
      : page.was === undefined
        ? ''
        : page.letter
          ? `${page.letter}${page.was}`
          : `was ${page.was}`;
    const lead = [page.number === undefined ? 'Deleted' : `Page ${page.number}`, origin]
      .filter(Boolean)
      .join(', ');
    const parts =
      page.number === undefined
        ? [lead]
        : [origin ? `${lead}, of ${page.total}` : `${lead} of ${page.total}`];
    if (page.removed && page.number !== undefined) parts.push('will be deleted');
    if (page.file) parts.push(`from ${page.file}`);
    if (page.rotation) parts.push(`rotated ${page.rotation} degrees`);
    if (page.part !== undefined) parts.push(`starts part ${page.part}`);
    if (page.failed) parts.push('no preview');
    if (page.carried) parts.push('being moved');
    return parts.join(', ');
  },
  caption: (page: CaptionParts) => {
    const origin = page.blank
      ? 'blank'
      : page.was === undefined
        ? ''
        : page.letter
          ? `${page.letter}${page.was}`
          : `was ${page.was}`;
    const lead = page.number === undefined ? 'Deleted' : String(page.number);
    return origin ? `${lead} · ${origin}` : lead;
  },
  noPreview: 'No preview',
  blankSheet: 'Blank',
  partStarts: (part: number) => `Part ${part}`,
  carrying: (count: number) => pluralize(count, 'page'),
  deletedMark: 'Deleted',

  // Announcements, read out by screen readers as things happen.
  pickedUp: (count: number) =>
    count === 1
      ? 'Page picked up. Arrow keys move it, Enter drops it, Escape cancels.'
      : `${count} pages picked up. Arrow keys move them, Enter drops them, Escape cancels.`,
  movedTo: (first: number, last: number, total: number) =>
    first === last
      ? `Position ${first} of ${total}.`
      : `Positions ${first} to ${last} of ${total}.`,
  dropped: (first: number, last: number, total: number) =>
    first === last
      ? `Dropped at position ${first} of ${total}.`
      : `Dropped at positions ${first} to ${last} of ${total}.`,
  moveCancelled: 'Move cancelled. Nothing changed.',
  cannotMoveDeleted: 'Deleted pages cannot be moved. Restore them first.',
  deletedCount: (count: number) => `${pluralize(count, 'page')} deleted.`,
  restoredCount: (count: number) => `${pluralize(count, 'page')} restored.`,
  turnedCount: (count: number, clockwise: boolean) =>
    `${pluralize(count, 'page')} rotated ${clockwise ? 'right' : 'left'}.`,
  duplicatedCount: (count: number) => `${pluralize(count, 'page')} duplicated.`,
  blankAdded: 'Blank page added.',
  splitSet: (count: number) =>
    count === 1 ? 'A new part starts here.' : `New parts start at ${count} pages.`,
  splitCleared: 'Split removed.',
  reversed: 'Order reversed.',
  backToOriginal: 'Back in the original order.',
  selectedCount: (count: number) => `${pluralize(count, 'page')} selected.`,
  selectionCleared: 'Selection cleared.',
  undone: 'Undone.',
  redone: 'Redone.',
  tooManyPagesNow: (limit: number) =>
    `The grid holds up to ${limit.toLocaleString('en')} pages. Delete some before adding more.`,

  // The selection bar.
  selectGroup: 'Select pages',
  selectAll: 'All',
  selectAllName: 'Select all pages',
  selectNone: 'None',
  selectNoneName: 'Select none',
  selectOdd: 'Odd',
  selectOddName: 'Select odd pages',
  selectEven: 'Even',
  selectEvenName: 'Select even pages',
  rangeLabel: 'Pages to select',
  rangeLabelMark: 'Pages to delete',
  rangePlaceholder: '1-3, 8, 12-',
  rangeApply: 'Select',
  rangeApplyMark: 'Mark for deletion',
  thumbnailSize: 'Thumbnail size',
  sizeSmall: 'Small',
  sizeMedium: 'Medium',
  sizeLarge: 'Large',
  hideDeleted: (count: number) => `Hide deleted (${count})`,
  showDeleted: (count: number) => `Show deleted (${count})`,

  // The action bar.
  actionsGroup: 'Page actions',
  selectionSummary: (selected: number) => `${selected} selected`,
  pagesSummary: (kept: number, all: number) =>
    kept === all ? pluralize(all, 'page') : `Keeping ${kept} of ${pluralize(all, 'page')}`,
  rotateLeft: 'Rotate left',
  rotateRight: 'Rotate right',
  remove: 'Delete',
  restore: 'Restore',
  restoreAll: 'Restore all',
  duplicate: 'Duplicate',
  addBlank: 'Add blank page',
  split: 'Split here',
  unsplit: 'Remove split',
  reverse: 'Reverse order',
  original: 'Original order',
  undo: 'Undo',
  redo: 'Redo',

  keyboardHelpTitle: 'Keyboard shortcuts',
  keyboardHelp: (keys: KeyHelp) =>
    [
      'Arrow keys move between pages; Home and End go to the ends of a row.',
      keys.mark
        ? 'Space or Enter marks a page for deletion, or brings it back.'
        : 'Space selects a page, Shift with an arrow key extends the selection, and Ctrl or Command with A selects every page.',
      keys.reorder
        ? 'Enter or M picks up the selected pages; the arrow keys then move them, Enter drops them and Escape puts them back.'
        : '',
      keys.remove && !keys.mark ? 'Delete removes the selected pages.' : '',
      keys.rotate ? 'R rotates right and Shift with R rotates left.' : '',
      'Ctrl or Command with Z undoes, and with Shift redoes.',
    ]
      .filter(Boolean)
      .join(' '),

  // Files.
  dropTitle: 'Drop a PDF here',
  dropTitleMany: 'Drop PDFs here',
  addAnother: 'Add another PDF',
  opening: (name: string) => `Opening ${name}…`,
  filesGroup: 'Files',
  fileChip: (name: string, pages: number) => `${name}, ${pluralize(pages, 'page')}`,
  selectFile: (name: string) => `Select the pages of ${name}`,
  startOver: 'Start over',
  dismiss: 'Dismiss',
  tooManyPages: (limit: number) =>
    `That would be more than ${limit.toLocaleString('en')} pages in one grid.`,
  tooManyPagesDetail: 'Split the PDF into smaller files first, or open fewer files at once.',
  noPagesFound: (name: string) => `${name} has no pages.`,
  unreadable: (name: string) => `${name} could not be read as a PDF.`,
  unreadableDetail: 'It may be damaged, or not a PDF at all.',
  protectedTitle: (name: string) => `${name} is password protected.`,
  protectedBody:
    'You can look through it here, but its pages cannot be saved until the file is unlocked. Remove the password with a PDF unlocking tool, then add the file again.',
  restrictedTitle: (name: string) => `${name} is encrypted to restrict editing.`,
  restrictedBody:
    'It opens without a password, so you can look through it here, but its pages cannot be saved until the restrictions are removed with a PDF unlocking tool.',

  // The password dialog.
  passwordTitle: (name: string) => `${name} needs a password`,
  passwordBody:
    'Enter the password to look at the pages. It is used in this tab only and never saved or sent anywhere. Saving changes to a protected file needs it unlocked first.',
  passwordLabel: 'Password',
  passwordOpen: 'Open',
  passwordSkip: 'Skip this file',
  passwordWrong: 'That password did not open the file. Check it and try again.',
  passwordOpening: 'Opening…',

  // Saving.
  writing: 'Writing the PDF…',
  writingPart: (part: number, total: number) => `Writing part ${part} of ${total}…`,
  readingFiles: 'Reading the pages…',
  zipping: 'Packing the ZIP…',
  cancel: 'Cancel',
  download: (name: string) => `Download ${name}`,
  resultSummary: (pages: number, size: number) =>
    `${pluralize(pages, 'page')}, ${formatBytes(size)}`,
  resultParts: (parts: number, size: number) => `${pluralize(parts, 'PDF')}, ${formatBytes(size)}`,
  resultStale: 'The pages changed since this file was made. Make it again to include the changes.',
  cannotSaveProtected: 'A protected file is in the way.',
  cannotSaveProtectedDetail:
    'Delete its pages from the grid, or unlock the file with a PDF unlocking tool and add it again.',
});
