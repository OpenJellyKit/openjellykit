import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const count = (value: number, singular: string, plural = `${singular}s`) =>
  `${formatNumber(value, 0)} ${value === 1 ? singular : plural}`;

/**
 * "a PNG image", "an MP3 audio": the article English wants before a kind's
 * label. Initialisms are read letter by letter, so it goes by the letter's name.
 */
function withArticle(label: string): string {
  const first = label.split(/[\s-]/, 1)[0] ?? '';
  const spelled = first.length > 1 && /^[A-Z0-9]+$/.test(first);
  const initial = first.charAt(0).toUpperCase();
  const vowelSound = (spelled ? 'AEFHILMNORSX8' : 'AEIOU').includes(initial);
  return `${vowelSound ? 'an' : 'a'} ${label}`;
}

/** A family of files, as a plural noun: "3 images". */
const FAMILY_NOUNS: Record<string, [singular: string, plural: string]> = {
  pdf: ['PDF', 'PDFs'],
  image: ['image', 'images'],
  audio: ['audio file', 'audio files'],
  video: ['video', 'videos'],
  text: ['text file', 'text files'],
  data: ['data file', 'data files'],
  sheet: ['spreadsheet', 'spreadsheets'],
  document: ['document', 'documents'],
  slides: ['presentation', 'presentations'],
  ebook: ['book', 'books'],
  archive: ['archive', 'archives'],
  font: ['font', 'fonts'],
  code: ['code file', 'code files'],
  subtitle: ['subtitle file', 'subtitle files'],
  email: ['email', 'emails'],
  model3d: ['3D model', '3D models'],
  key: ['key file', 'key files'],
  binary: ['other file', 'other files'],
};

const INTENTS: Record<string, string> = {
  convert: 'Convert',
  compress: 'Compress',
  edit: 'Edit',
  organize: 'Organize',
  extract: 'Extract',
  inspect: 'Inspect',
  protect: 'Protect',
  create: 'Create',
};

const SIGNAL_REASONS: Record<string, string> = {
  encrypted: 'It is password-protected',
  undecodable: 'This browser cannot display it',
  mismatch: 'Its name does not match what it is',
  unknown: 'Its type is not recognised',
  scanned: 'It looks scanned',
  large: 'It is large',
  veryLarge: 'It is very large',
  manyPages: 'It has many pages',
  manyRows: 'It has many rows',
  small: 'It is small',
  short: 'It is short',
  hasGps: 'It carries a location',
  hasExif: 'It carries camera data',
  hasForm: 'It has a form',
  screenshot: 'It looks like a screenshot',
  parseError: 'It has a syntax error',
  parseWarnings: 'It has formatting problems',
  fromFolder: 'These came from a folder',
  duplicateSizes: 'Some of these look identical',
  checksumListPresent: 'There is a checksum list with them',
  containsUrls: 'It contains links',
  containsEmails: 'It contains email addresses',
  containsTables: 'It contains tables',
  arrayOfObjects: 'It is a list of records',
  semicolonDelimited: 'It is separated by semicolons',
  svgHasScripts: 'It contains scripts',
  animated: 'It is animated',
  transparent: 'It has transparency',
  multiPage: 'It has several pages',
  notUtf8: 'It is not UTF-8',
  crlf: 'It has Windows line endings',
  looksBase64: 'It looks like Base64',
  looksOpenApi: 'It looks like an API description',
  looksJwk: 'It looks like a key',
  jsonWithComments: 'It has comments',
};

const BLOCKED_BY: Record<string, string> = {
  encrypted: 'Cannot open a password-protected file.',
  undecodable: 'This browser cannot decode the file.',
  scanned: 'Needs text, and this looks scanned.',
  mismatch: 'The file is not what its name says.',
};

const TEXT_KINDS: Record<string, string> = {
  jwt: 'a JSON Web Token',
  url: 'a link',
  githubUrl: 'a GitHub link',
  json: 'JSON',
  csv: 'a table',
  xml: 'XML',
  yaml: 'YAML',
  markdown: 'Markdown',
  sql: 'SQL',
  html: 'HTML',
  base64: 'Base64',
  hex: 'hexadecimal bytes',
  percentEncoded: 'percent-encoded text',
  cron: 'a cron schedule',
  color: 'a color',
  unixTimestamp: 'a Unix timestamp',
  userAgent: 'a browser user agent',
  pemCertificate: 'a PEM certificate or key',
  sshPublicKey: 'an SSH public key',
  emailHeaders: 'email headers',
  httpHeaders: 'HTTP headers',
  curlCommand: 'a curl command',
  dockerRun: 'a docker run command',
  iban: 'an IBAN',
  vatNumber: 'a VAT number',
  cardNumber: 'a card number',
  semver: 'a version number',
  hashString: 'a hash',
  regex: 'a regular expression',
  idnDomain: 'an internationalised domain name',
  twoBlocks: 'two pieces of text to compare',
  prose: 'plain text',
};

/**
 * The words of the file layer and the launcher: what the site says when it is
 * given a file. Loaded with that code, the first time a file arrives.
 */
export const s = defineStrings('site/files', {
  /* While files are held over the window, once the browser says what they are */
  dragOne: (family: string) => {
    const named = withArticle((FAMILY_NOUNS[family] ?? ['file'])[0]);
    return `${named.charAt(0).toUpperCase()}${named.slice(1)}.`;
  },
  dragMany: (files: number, family: string | null) => {
    const [singular, plural] = (family ? FAMILY_NOUNS[family] : undefined) ?? ['file', 'files'];
    return `${count(files, singular, plural)}.`;
  },
  dragHint: (files: number) =>
    files === 1 ? 'Drop it to see what you can do.' : 'Drop them to see what you can do.',

  /* The header chip */
  filesReady: (files: number) => `${count(files, 'file')} ready`,
  filesReadyLabel: (files: number) => `${count(files, 'file')} ready. Open the file launcher.`,
  textReady: 'Pasted text ready',
  textReadyLabel: 'Pasted text ready. Open the file launcher.',

  /* What happened to files given on a tool page, or handed to one */
  addedToTool: (files: number, tool: string) => `Added ${count(files, 'file')} to ${tool}.`,
  openedInTool: (files: number, tool: string) => `Opened ${count(files, 'file')} in ${tool}.`,
  tookSome: (taken: number, total: number, tool: string) =>
    `${tool} took ${formatNumber(taken, 0)} of ${count(total, 'file')}. The rest are still ready.`,
  tookNone: (tool: string) => `${tool} could not take these files. They are still ready.`,
  toolBusy: (tool: string) =>
    `${tool} is busy and cannot take files right now. They are still ready.`,
  textAdded: (tool: string) => `Pasted the text into ${tool}.`,
  textNoField: (tool: string) =>
    `${tool} has no field to put the text in. Paste it where you need it.`,
  nothingToOpen: 'There was nothing to open: only system files, which are skipped.',
  pasteBlocked: 'The browser did not allow reading the clipboard. Press Ctrl+V, or ⌘V on a Mac.',
  clipboardEmpty: 'The clipboard holds nothing this site can open.',

  /* A hand-off that could not be completed */
  lostTitle: 'The files you chose did not come through',
  lostBody:
    'This page was loaded afresh, and files are never stored, so there was nothing to carry them. Choose them again.',
  lostToast: 'The files you chose did not come through. Choose them again.',
  chooseAgain: 'Choose files',
  dismiss: 'Dismiss',
  openAFile: 'Open a file',

  /* The launcher: frame */
  launcherCouldNotLoad:
    'The file launcher could not load. Check your connection and try again. Your files are still here.',
  close: 'Close',
  privacy: 'Read in this tab only. Nothing is uploaded.',
  titleOne: (name: string) => `What do you want to do with ${name}?`,
  titleMany: (files: number, noun: string) =>
    `What do you want to do with these ${formatNumber(files, 0)} ${noun}?`,
  titleText: 'What do you want to do with this text?',
  titleEmpty: 'Open a file',
  nounFiles: 'files',
  /** A kind's label in the plural: "PDF document" becomes "PDF documents". */
  pluralKind: (label: string) => (/(s|x|ch|sh)$/i.test(label) ? `${label}es` : `${label}s`),
  contextTook: (tool: string, taken: number) =>
    `${tool} took ${count(taken, 'file')}. Here is what fits the rest.`,
  contextRefused: (tool: string) => `${tool} does not take this. Here is what does.`,
  contextPaused: (tool: string) =>
    `${tool} is busy and cannot take files right now. They are kept here: choose it again when it is done, or pick another tool.`,

  /* The launcher: files */
  yourFiles: 'Your files',
  addMore: 'Add more',
  paste: 'Paste',
  chooseFiles: 'Choose files',
  chooseFolder: 'Choose a folder',
  clearAll: 'Clear all',
  remove: (name: string) => `Remove ${name}`,
  removed: (name: string) => `Removed ${name}.`,
  cleared: (files: number) => `Cleared ${count(files, 'file')}.`,
  undo: 'Undo',
  reading: 'Reading…',
  readingProgress: (done: number, total: number) =>
    `Reading ${formatNumber(done, 0)} of ${formatNumber(total, 0)}`,
  unknownKind: 'Unknown type',
  emptyFile: 'Empty file (0 bytes)',
  unreadable: (name: string) =>
    `Could not read ${name}. If it is in a cloud drive, make sure it is downloaded to this device, then add it again.`,
  showAll: (files: number) => `Show all ${formatNumber(files, 0)}`,
  showFewer: 'Show fewer',
  summaryKind: (files: number, label: string) => `${formatNumber(files, 0)} × ${label}`,
  skippedSystem: (files: number) => `Skipped ${count(files, 'system file')}.`,
  truncated: (limit: number) =>
    `Took the first ${formatNumber(limit, 0)} files. The rest were left out.`,
  duplicates: (first: string, second: string) => `${first} and ${second} look identical.`,
  removeCopy: 'Remove the copy',
  inFolder: (path: string) => `in ${path}`,

  /* A mixed set, split by family */
  subsetsLabel: 'Which files',
  subsetAll: (files: number) => `All ${count(files, 'file')}`,
  subsetOne: (label: string) => `1 ${label}`,
  subsetMany: (files: number, plural: string) => `${formatNumber(files, 0)} ${plural}`,
  subsetFamily: (files: number, family: string) => {
    const [singular, plural] = FAMILY_NOUNS[family] ?? ['file', 'files'];
    return count(files, singular, plural);
  },

  /* Warnings on a file */
  mismatch: (extension: string, actual: string) =>
    `Named .${extension}, is ${withArticle(actual)}.`,
  mismatchUnknown: (extension: string, claimed: string) =>
    `Named .${extension}, but it is not ${withArticle(claimed)}.`,
  encrypted: 'Password-protected.',
  undecodable: (label: string) => `This browser cannot display ${withArticle(label)}.`,
  scanned: 'Looks scanned: the pages are pictures with no text layer.',
  svgScripts: 'Contains scripts. Open it only if you trust where it came from.',
  parseError: 'Has a syntax error.',
  parseErrorAt: (line: number, column: number) =>
    `Has a syntax error at line ${formatNumber(line, 0)}, column ${formatNumber(column, 0)}.`,
  veryLarge: 'Over 1 GB. Some tools will be slow with it, or run out of memory.',

  /* The launcher: suggestions */
  suggested: 'Suggested',
  allTools: (tools: number) => `All ${count(tools, 'tool')} that fit`,
  filterLabel: 'Filter tools for these files',
  filterPlaceholder: (tools: number) => `Filter ${count(tools, 'tool')}`,
  filterResults: (tools: number) => count(tools, 'match', 'matches'),
  filterNoMatch: (query: string) => `No tool that fits matches “${query}”.`,
  searchAllTools: 'Search all tools',
  intent: (intent: string) => INTENTS[intent] ?? intent,
  groupCount: (tools: number) => count(tools, 'tool'),
  openInNewTab: (tool: string) => `Open ${tool} in a new tab`,
  heavy: 'Loads an engine on first use',
  oversize: 'Large for this tool',
  loadingTools: 'Loading the tool list…',
  indexFailed:
    'The tool list could not load. Check your connection and try again. Your files are still here.',
  tryAgain: 'Try again',
  nothingFits: (label: string) =>
    `Recognised as ${withArticle(label)}. No tool here opens it yet, but these work on any file.`,
  nothingFitsUnknown: 'Not a type this site recognises. These work on any file.',
  nothingFitsTogether:
    'No tool takes all of these together. Choose a group above, or remove a file.',
  onlyEmpty: 'There is nothing in this file to work on.',

  /* Why a tool is suggested */
  reasonBestFor: (label: string) => `Made for ${withArticle(label)}`,
  reasonSet: (files: number) => `Works on all ${formatNumber(files, 0)} files`,
  reasonPairing: 'Uses these files together',
  reasonPersonal: 'One of your tools',
  reasonPartial: (takes: number, total: number) =>
    takes === 1
      ? `Takes one file at a time: the first of your ${formatNumber(total, 0)}`
      : `Takes ${formatNumber(takes, 0)} of your ${formatNumber(total, 0)} files`,
  reasonSignal: (signal: string) => SIGNAL_REASONS[signal] ?? '',

  /* Tools that cannot work on the file as it is */
  blockedHeading: 'Needs a step first',
  blockedBy: (signal: string) => BLOCKED_BY[signal] ?? 'Cannot work on this file as it is.',
  firstStep: (action: string, tool: string) => `First: ${action} (${tool})`,
  openAnyway: 'Open anyway',
  openAnywayIn: (tool: string) => `Open anyway: ${tool}`,

  /* Pasted text */
  pastedText: 'Pasted text',
  recognisedAs: (signal: string) => `Looks like ${TEXT_KINDS[signal] ?? 'plain text'}.`,
  textCharacters: (chars: number) => count(chars, 'character'),
  textTools: 'For this text',
  asAFile: (name: string) => `Or work on it as a file (${name})`,
  urlNotFetched:
    'Links are not downloaded: this site never fetches anything. To work on the file a link points to, download it first, then drop it here.',
  nothingForText: 'No tool recognises this text in particular.',

  /* The empty launcher */
  emptyTitle: 'Drop files anywhere on the page',
  emptyHint: 'or choose them, or paste. You will be shown the tools that fit.',

  /* Screen reader */
  announceOne: (name: string, facts: string, suggestions: number, tools: number) =>
    `Read ${name}: ${facts}. ${count(suggestions, 'suggestion')}, ${count(tools, 'tool')} in total.`,
  announceMany: (files: number, first: string) =>
    `Read ${count(files, 'file')}. ${first} is suggested first.`,
  announceNone: (files: number) => `Read ${count(files, 'file')}. No tool fits them together.`,
  announceText: (signal: string, tools: number) =>
    `Looks like ${TEXT_KINDS[signal] ?? 'plain text'}. ${count(tools, 'tool')} for this text.`,
});
