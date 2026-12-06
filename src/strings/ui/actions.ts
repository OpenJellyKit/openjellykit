import { defineStrings } from '@/lib/strings';

/** The words of the copy and download buttons in src/ui/actions.tsx. */
export const s = defineStrings('ui/actions', {
  copy: 'Copy',
  copied: 'Copied to clipboard',
  copyBlocked: 'Copying was blocked by the browser',
  downloadFailed: 'That download could not be prepared',
  download: (filename: string) => `Download ${filename}`,
});
