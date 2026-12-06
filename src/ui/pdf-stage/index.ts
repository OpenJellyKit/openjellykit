/**
 * The PDF stage: one page of a PDF drawn to fit its column, with boxes on it
 * that a person places, drags, resizes and removes.
 *
 *   import { PageNav, PasswordPrompt, PdfStage, usePdfFile } from '@/ui/pdf-stage';
 *
 * The boxes and every change to them are `@/engines/page-marks`; this area is
 * its interface. Reference: docs/SHELLS.md, "UI areas", and README.md beside
 * this file.
 */
export { usePdfFile } from './document';
export type { OpenedPdf, PdfFile, PdfFileState, StageProtection } from './document';

export { PdfStage } from './PdfStage';
export type { PdfStageProps, StageMark } from './PdfStage';

export { PageNav } from './PageNav';
export type { PageNavProps } from './PageNav';

export { PasswordPrompt } from './PasswordPrompt';
export type { PasswordPromptProps } from './PasswordPrompt';

// Drawing a page off screen, for a tool that writes pixels of its own (a flattened page).
export { drawPage, releaseCanvas, shownSize } from './render';
export type { DrawnPage, ShownSize } from './render';
