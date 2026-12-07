import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/markdown-diff', {
  show: 'Show',
  source: 'Source lines',
  rendered: 'Rendered',
  ignoreWhitespace: 'Ignore whitespace changes',
  gfm: 'GitHub Flavored Markdown',
  original: 'Original',
  changed: 'Changed',
  originalText: 'Original Markdown',
  changedText: 'Changed Markdown',
  pasteOriginal: 'Paste or open the earlier version',
  pasteChanged: 'Paste or open the later version',
  openOriginal: 'Open the original file',
  openChanged: 'Open the changed file',
  loadSample: 'Load sample documents',
  swap: 'Swap original and changed',
  clear: 'Clear both texts',
  differences: 'Differences',
  comparing: 'Comparing the documents',
  nothingYet: 'Nothing to compare yet',
  nothingYetHint: 'Paste or open a Markdown document on each side.',
  identical: 'The two documents are identical.',
  identicalIgnoringSpace: 'The two documents differ only in whitespace.',
  lineChanges: (added: number, removed: number) =>
    `${pluralize(added, 'line')} added, ${pluralize(removed, 'line')} removed.`,
  blockChanges: (added: number, removed: number) =>
    `${pluralize(added, 'block')} added, ${pluralize(removed, 'block')} removed.`,
  changes: 'Changes',
  added: 'Added',
  removed: 'Removed',
  unchanged: 'Unchanged',
  renderedNote:
    'Each changed paragraph, list, table or code block is shown whole: the earlier version marked Removed, the later one marked Added.',
  tooDifferent: 'These documents differ in too many places to line up. Compare shorter sections.',
  sampleOriginal:
    '# Onboarding checklist\n\nWelcome to the team! Work through this list in your first week.\n\n- [ ] Set up your laptop\n- [ ] Read the handbook\n- [ ] Meet your buddy\n\n## Accounts\n\n| System | Owner |\n| --- | --- |\n| Email | IT |\n| Payroll | HR |\n\nQuestions go to the #help channel.\n',
  sampleChanged:
    '# Onboarding checklist\n\nWelcome to the team! Work through this list in your **first two weeks**.\n\n- [x] Set up your laptop\n- [ ] Read the handbook\n- [ ] Meet your buddy\n- [ ] Book a lunch with your manager\n\n## Accounts\n\n| System | Owner |\n| --- | --- |\n| Email | IT |\n| Payroll | Finance |\n\nQuestions go to the #help channel.\n',
});
