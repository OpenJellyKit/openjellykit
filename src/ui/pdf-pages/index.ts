/**
 * The PDF page area: thumbnails of the pages of one or more PDFs that a
 * person can select, drag, rotate and delete, and the way to write the result.
 *
 *   import { PageDesk, PageOutput, usePageDesk } from '@/ui/pdf-pages';
 *
 * The list of pages and everything done to it is `@/engines/pdf-pages`; this
 * area is its interface. Reference: docs/SHELLS.md, "UI areas", and README.md
 * beside this file.
 */
export { usePageDesk, MAX_GRID_PAGES } from './desk';
export type { DeskSource, IntakeItem, PageDesk as PageDeskState, Protection } from './desk';

// The desk and its way out. Both load the grid's code only when a file arrives.
export { PageDesk, PageOutput } from './PageDesk';
export type { PageDeskProps } from './PageDesk';
export type { OutputPlan, PageOutputProps } from './PageOutput';

// The parts, for a layout of one's own. Importing these brings their code with the page.
export { PageGrid } from './PageGrid';
export type { GridSize, PageFeatures, PageGridProps } from './PageGrid';
export { ActionBar, SelectionBar } from './PageToolbar';
