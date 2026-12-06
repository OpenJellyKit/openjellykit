import { defineStrings } from '@/lib/strings';

/** The families of file on the drop target's index tabs, as a person would name them. */
const KIND_TABS: Record<string, string> = {
  pdf: 'PDF',
  image: 'Images',
  video: 'Video',
  audio: 'Audio',
  document: 'Documents',
  sheet: 'Spreadsheets',
  data: 'Data',
  text: 'Text',
  code: 'Code',
  archive: 'Archives',
  slides: 'Slides',
  ebook: 'E-books',
  font: 'Fonts',
  subtitle: 'Subtitles',
  email: 'Email',
  model3d: '3D',
  key: 'Keys',
};

/**
 * A few of the formats the drop target takes, as it lists them: the ones people
 * arrive holding. Names of formats, not language; each is checked against what
 * the tools declare (kind-tabs.test.ts), so the list cannot promise one that
 * nothing takes.
 */
export const FILE_FORMATS = ['PDF', 'PNG', 'JPG', 'SVG', 'ZIP', 'MP3', 'MP4'] as const;
/** The same for text that is pasted in, which is recognised by what it says. */
export const PASTE_FORMATS = ['JSON', 'CSV', 'JWT', 'URL'] as const;

/**
 * The words of the file entry points that are part of a page's HTML: the home
 * page's hero, the surface that answers a drag on every page, and the buttons
 * that open the file picker. Rendered on the server only, so they add nothing
 * to any script.
 */
export const s = defineStrings('site/file-entry', {
  /* The home page's hero */
  invitation: 'Drop anything',
  // Nothing can be dragged in on a touch screen: there the same place says this.
  invitationTouch: 'Open anything',
  figureItOut: 'We’ll figure out what it is.',
  formatsFiles: 'Files',
  formatsPaste: 'Or paste',
  orSearchTools: (toolCount: number) => `Or search ${toolCount} tools`,
  filesStay: 'Files stay on this device. Nothing is uploaded.',
  chooseAFile: 'Choose a file',
  paste: 'Paste',
  pasteFromClipboard: 'Paste a file or text from the clipboard',
  kindTab: (family: string) => KIND_TABS[family] ?? '',

  /* While a file is held over the window. The first two are replaced once its kind is known. */
  dropHere: 'Drop it here.',
  dropHint: 'You will see everything you can do with it.',
  dropAnywhere: 'Drop anywhere on this page. Nothing is uploaded.',
  dropToUseIn: (tool: string) => `Drop to use in ${tool}`,
  dropHereToFind: 'Or drop here to see every tool that takes it',
  staysHere: 'Nothing is uploaded. Files stay on this device.',

  /* The header */
  openAFile: 'Open a file',
});
