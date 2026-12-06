import { code } from '@/lib/strings';

/** The class of the copy of the document that only exists for printing. */
export const PRINT_ROOT = 'bd-print-root';

/*
 * The document is paper: black on white in both themes, on screen and in
 * print, so these colors are the document's own and not the site's tokens.
 * When printing, everything on the page but the print copy is hidden, so the
 * browser's "Save as PDF" writes the document alone with no blank pages after it.
 */
export const SHEET_CSS = code`
.bd-sheet { background: #fff; color: #1a1a1a; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif; font-size: 13px; line-height: 1.45; padding: 24px; border-radius: 6px; }
.bd-title { font-size: 24px; font-weight: 700; margin: 0; }
.bd-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px 24px; margin-bottom: 20px; }
.bd-meta { display: grid; grid-template-columns: auto auto; gap: 2px 12px; margin: 0; }
.bd-meta dt { color: #555; }
.bd-meta dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.bd-parties { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 16px; margin-bottom: 20px; }
.bd-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #555; margin: 0 0 4px; font-weight: 600; }
.bd-pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.bd-scroll { overflow-x: auto; }
.bd-table { width: 100%; border-collapse: collapse; }
.bd-table th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #555; border-bottom: 1.5px solid #1a1a1a; padding: 6px 8px; white-space: nowrap; }
.bd-table td { border-bottom: 1px solid #d4d4d4; padding: 6px 8px; vertical-align: top; }
.bd-table th:first-child, .bd-table td:first-child { padding-left: 0; }
.bd-table th:last-child, .bd-table td:last-child { padding-right: 0; }
.bd-table .bd-num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.bd-desc { overflow-wrap: anywhere; min-width: 8em; white-space: pre-wrap; }
.bd-totals { margin: 16px 0 0 auto; width: min(100%, 320px); border-collapse: collapse; }
.bd-totals th { text-align: left; font-weight: 400; color: #333; padding: 3px 12px 3px 0; }
.bd-totals td { text-align: right; padding: 3px 0; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bd-totals .bd-strong th, .bd-totals .bd-strong td { font-weight: 700; font-size: 15px; color: #1a1a1a; border-top: 1.5px solid #1a1a1a; padding-top: 6px; }
.bd-block { margin-top: 20px; }
.bd-sign { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 24px; margin-top: 12px; }
.bd-line { border-bottom: 1px solid #1a1a1a; height: 36px; }
.${PRINT_ROOT} { display: none; }
@media print {
  html, body { background: #fff !important; }
  body > *:not(.${PRINT_ROOT}) { display: none !important; }
  .${PRINT_ROOT} { display: block !important; }
  .${PRINT_ROOT} .bd-sheet { padding: 0; border-radius: 0; font-size: 10.5pt; }
  .bd-scroll { overflow: visible; }
  .bd-table tr, .bd-totals, .bd-block { break-inside: avoid; }
  @page { margin: 16mm 14mm; }
}
`;
