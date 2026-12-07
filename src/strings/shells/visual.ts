import { defineStrings } from '@/lib/strings';

/** The words of VisualShell. */
export const s = defineStrings('shells/visual', {
  controlsTitle: 'Controls',
  previewTitle: 'Preview',
  reset: 'Reset to defaults',
  resetWord: 'Reset',
  chooseImage: 'Choose an image',
  removeImage: 'Remove image',
  emptyTitle: 'Choose an image to begin',
  emptyHint: 'The preview appears here. Your image stays on this device.',
  defaultAlt: 'Preview of the result',
  pixels: (width: number, height: number) => `${width} × ${height} px`,
  downloadFormat: (format: string) => `Download ${format}`,
  downloadNamed: (filename: string) => `Download ${filename}`,
  webp: 'WebP',
  copyImage: 'Copy image',
  copy: 'Copy',
  save: 'Save',
  saveNamed: (filename: string) => `Save ${filename}`,
  copyNamed: (label: string) => `Copy ${label}`,
  saveAsFormat: (format: string) => `Save as ${format}`,
  // The result bar under the preview. Its name tells it apart from the pane above it.
  resultBar: 'Save, copy or share',
  imageReady: 'Image ready',
  codeReady: (label: string) => `${label} ready`,
  imageCopied: 'Image copied to clipboard',
  imageNotCopied: 'This browser cannot copy images. Download it instead.',
  saveFailed: (format: string) => `This browser could not save a ${format} file`,
  exportFailed: 'That file could not be created',
  noDrawingSurface: 'This browser could not create a drawing surface.',
  outputTooLarge: (width: number, height: number) =>
    `That image (${width} × ${height} px) is too large for this browser to draw.`,
});
