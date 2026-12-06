import { code } from '@/lib/strings';
import type { Options } from './options';

/** The class of the copy of the calendar that only exists for printing. */
export const PRINT_ROOT = 'pc-print-root';

/** Height of the month view on paper, in millimetres, leaving room for the title and margins. */
export const PRINT_GRID_MM: Record<Options['orientation'], number> = {
  landscape: 150,
  portrait: 215,
};

/*
 * The calendar is paper: black on white in both themes, on screen and in
 * print, so these colors are the sheet's own and not the site's tokens. When
 * printing, everything on the page but the print copy is hidden.
 */
export function sheetCss(orientation: Options['orientation']): string {
  return code`
.pc-sheet { background: #fff; color: #1a1a1a; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif; padding: 20px; border-radius: 6px; min-width: 640px; }
.pc-title { font-size: 26px; font-weight: 700; margin: 0 0 12px; line-height: 1.2; }
.pc-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
.pc-grid th { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: #444; padding: 4px 6px; text-align: left; border-bottom: 1.5px solid #1a1a1a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-grid td { border: 1px solid #bdbdbd; vertical-align: top; height: 92px; padding: 4px 6px; overflow: hidden; }
.pc-grid .pc-wk { width: 40px; text-align: center; color: #666; font-size: 11px; border-left: 0; }
.pc-grid th.pc-wk { text-align: center; }
.pc-grid .pc-out { background: #f3f3f3; }
.pc-day { font-size: 15px; font-weight: 700; }
.pc-event { font-size: 11px; line-height: 1.3; margin: 2px 0 0; overflow-wrap: anywhere; }
.pc-more { font-size: 11px; color: #555; margin: 2px 0 0; }
.pc-year { display: grid; grid-template-columns: repeat(${orientation === 'portrait' ? 3 : 4}, minmax(0, 1fr)); gap: 16px 20px; }
.pc-mini { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11px; text-align: center; font-variant-numeric: tabular-nums; }
.pc-mini caption { font-weight: 700; font-size: 13px; text-align: left; padding-bottom: 4px; }
.pc-mini th { color: #555; font-weight: 600; padding: 1px 0; }
.pc-mini td { padding: 2px 0; }
.pc-mini .pc-wk { color: #888; font-size: 9px; }
.pc-mark { font-weight: 800; text-decoration: underline; text-underline-offset: 2px; }
.pc-list { columns: 2; column-gap: 24px; font-size: 11px; margin: 16px 0 0; padding: 0; list-style: none; }
.pc-list li { break-inside: avoid; margin-bottom: 2px; overflow-wrap: anywhere; }
.pc-list b { display: inline-block; min-width: 4.5em; }
.${PRINT_ROOT} { display: none; }
@page { size: ${orientation}; margin: 12mm; }
@media print {
  html, body { background: #fff !important; }
  body > *:not(.${PRINT_ROOT}) { display: none !important; }
  .${PRINT_ROOT} { display: block !important; }
  .${PRINT_ROOT} .pc-sheet { padding: 0; border-radius: 0; min-width: 0; }
  .pc-grid td { height: var(--pc-row); }
  .pc-mini, .pc-list li { break-inside: avoid; }
  .pc-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
}
