import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/html-markdown', {
  tooDeep:
    'This document is nested too deeply to convert (elements inside each other far too many levels deep).',
  noParser:
    'This browser cannot read HTML documents here, so the conversion was stopped. Try a current version of Chrome, Edge, Firefox or Safari.',
});
