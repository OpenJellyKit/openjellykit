import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/conventional-commit-builder', {
  formTitle: 'Commit',
  resultTitle: 'Message',
  type: 'Type',
  typeFeat: 'feat: a new feature',
  typeFix: 'fix: a bug fix',
  typeDocs: 'docs: documentation only',
  typeStyle: 'style: formatting, no code change',
  typeRefactor: 'refactor: neither fix nor feature',
  typePerf: 'perf: performance',
  typeTest: 'test: tests only',
  typeBuild: 'build: build system or dependencies',
  typeCi: 'ci: continuous integration',
  typeChore: 'chore: maintenance',
  typeRevert: 'revert: undo an earlier commit',
  scope: 'Scope',
  scopeHelp: 'Optional. The part of the code base this touches, such as parser or api.',
  scopePlaceholder: 'parser',
  description: 'Description',
  descriptionPlaceholder: 'accept arrays in the config file',
  body: 'Body',
  bodyHelp: 'Optional. Why the change was made and how it differs from before.',
  wrapBody: 'Wrap body at 72 characters',
  breaking: 'Breaking change',
  breakingHelp: 'Adds ! after the type so tools that read the history bump the major version.',
  breakingNote: 'What breaks',
  breakingNoteHelp: 'Optional. Written as a BREAKING CHANGE footer.',
  footers: 'Footers',
  footersHelp:
    'Optional. One per line, as Token: value or Token #value. Indent a line to continue.',
  footersPlaceholder: 'Refs: #123',

  needDescription: 'Write a short description of the change.',
  badScope: 'The scope cannot contain brackets, a colon or a line break.',
  badFooter: (line: number, text: string) =>
    `Footer line ${line} (“${text}”) is not in the form Token: value or Token #value.`,
  footerTokenHint:
    'A token is one word, with hyphens instead of spaces (Reviewed-by), or BREAKING CHANGE.',
  continuationFirst: 'The first footer line cannot be indented: it has no footer to continue.',

  valid: 'This is a valid Conventional Commits message.',
  validWithNotes: (count: number) =>
    `This is a valid Conventional Commits message, with ${pluralize(count, 'suggestion')}.`,
  releaseImpact: 'Release impact',
  major: 'Major',
  minor: 'Minor',
  patch: 'Patch',
  none: 'None',
  impactHintMajor: 'A breaking change',
  impactHintMinor: 'A new feature',
  impactHintPatch: 'A bug fix',
  impactHintNone: 'No release by this commit alone',
  headerLength: 'Header length',
  characters: (count: number) => pluralize(count, 'character'),
  message: 'Commit message',
  command: 'Command',
  details: 'Details',
  headerTooLong: (count: number) =>
    `The header is ${count} characters. Many projects keep it to 72 or fewer so it is not cut off in logs.`,
  endsWithPeriod: 'Descriptions usually leave out the full stop at the end.',
  startsUpper: 'Descriptions usually start with a lowercase letter, in the imperative: add, fix.',
  scopeSpaces: 'Scopes are usually one word. Some commit linters reject spaces in a scope.',
});
