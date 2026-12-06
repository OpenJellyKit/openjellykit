/**
 * The two names the boot script, the reporting chunk and the app share:
 * where the person's choice is stored, and the window property through which
 * the boot script's listener can be handed an error the app caught itself.
 * Dependency-free so that importing it costs a page next to nothing.
 */

/** localStorage name (behind the site's prefix) of the Settings switch. */
export const ERROR_REPORTS_SETTING = 'error-reports';

/** The window property the boot script keeps its state on. */
export const ERROR_REPORTS_STATE = '__errorReports';

/** Whether this browser sends error reports, where a build has them. */
export type ErrorReportsChoice = 'send' | 'off';

/**
 * Hands an error that an error boundary caught (so it never reached the
 * window) to the boot script's listener, which applies the same rules as to
 * an uncaught one. Does nothing in a build without error reports.
 */
export function reportCaughtError(error: unknown): void {
  const state = (window as unknown as Record<string, { report?: (error: unknown) => void }>)[
    ERROR_REPORTS_STATE
  ];
  state?.report?.(error);
}
