import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/markdown', {
  taskDone: 'Done',
  taskOpen: 'Not done',
  untitled: 'Document',
  tooDeep:
    'This Markdown is nested too deeply to render (quotes or lists inside each other far too many levels deep).',
  unsupported:
    'This browser cannot clean HTML safely, so the conversion was stopped. Try a current version of Chrome, Edge, Firefox or Safari.',
});
