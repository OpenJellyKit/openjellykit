import { defineStrings } from '@/lib/strings';

/** The words of CalculatorShell. */
export const s = defineStrings('shells/calculator', {
  formTitle: 'Inputs',
  resultTitle: 'Result',
  reset: 'Reset to defaults',
  resetWord: 'Reset',
  copyLink: 'Copy link',
  linkCopied: 'Link to this calculation copied',
  linkNotCopied: 'Copy the address from the address bar instead',
  headline: (label: string, value: string) => `${label}: ${value}`,
  updated: 'Result updated',
  workedOut: 'Worked out',
  copySummary: 'Copy summary',
  // The result bar under the figures. Its name tells it apart from the pane above it.
  resultBar: 'Copy, share or print',
});
