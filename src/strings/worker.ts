import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/worker', {
  stopped: 'The part of this tool that does the work stopped unexpectedly.',
  stoppedDetail: 'Reload the page and try again.',
  unavailable: 'This browser could not start the part of this tool that does the work.',
  notLoaded: 'The part of this tool that does the work could not be loaded.',
  notLoadedDetail: 'Check the connection and try again.',
  garbled: 'The part of this tool that does the work sent back something unreadable.',
  interrupted: 'The work was stopped because another task on this page was cancelled.',
  interruptedDetail: 'Run it again.',
});
