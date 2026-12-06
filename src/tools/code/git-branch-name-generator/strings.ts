import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/git-branch-name-generator', {
  formTitle: 'Branch',
  resultTitle: 'Branch name',
  type: 'Type prefix',
  feature: 'feature/',
  bugfix: 'bugfix/',
  hotfix: 'hotfix/',
  release: 'release/',
  chore: 'chore/',
  docs: 'docs/',
  refactor: 'refactor/',
  test: 'test/',
  noPrefix: 'No prefix',
  ticket: 'Ticket ID',
  ticketHelp: 'Optional. An issue key or number, such as PROJ-142 or 873.',
  ticketPlaceholder: 'PROJ-142',
  description: 'Description',
  descriptionPlaceholder: 'Add CSV export to the reports page',
  wordSeparator: 'Word separator',
  hyphen: 'Hyphen -',
  underscore: 'Underscore _',
  lowercase: 'Lowercase the ticket ID',
  maxLength: 'Maximum length',
  characters: 'characters',
  sampleDescription: 'Add CSV export to the reports page',
  sampleTicket: 'PROJ-142',

  needSomething: 'Enter a ticket ID or a description.',
  nothingUsable:
    'Nothing in the ticket ID or description can go in a branch name. Use Latin letters or digits.',
  tooShort: (needed: number) =>
    `The maximum length is too short for the prefix and ticket ID. Allow at least ${needed} characters.`,

  ready: 'Ready to use as a git branch name.',
  shortened: (from: number, to: number) =>
    `The description was shortened at a word boundary, from ${from} to ${to} characters, to fit the maximum length.`,
  dropped:
    'Characters other than Latin letters and digits were left out, so the name works in every terminal and tool.',
  length: 'Length',
  lengthValue: (count: number, max: number) => `${count} of ${max}`,
  name: 'Name',
  createCommand: 'Create and switch',
  pushCommand: 'Publish',
});
