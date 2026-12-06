/**
 * The reporting chunk. Nothing in the app imports this file: the build bundles
 * it on its own (scripts/build-reporter.mjs) to /_reports/reporter.<hash>.js,
 * and the boot script fetches it with import() the first time an uncaught
 * error happens on a page. A page on which nothing goes wrong never loads it.
 *
 * The library is used as a bare client: no integrations at all, so nothing
 * records clicks, input, the console, network requests or navigation, no
 * session, no tracing, no replay, no feedback widget, and no breadcrumbs. It
 * collects no user, cookies, headers or query strings, and every report goes
 * through `scrubEvent` (src/lib/error-reports.ts), which builds what is sent
 * from an allow-list. Reports go to this site's own address, which the host
 * forwards (see REPORTS_TUNNEL); the content security policy is unchanged.
 */
import { BrowserClient, defaultStackParser, makeFetchTransport, Scope } from '@sentry/browser';
import type { ErrorEvent, EventHint } from '@sentry/browser';
import {
  createReportGate,
  isExpectedFailure,
  reportKey,
  stackIsOwn,
  scrubEvent,
  type IncomingEvent,
  type ReportContext,
} from '@/lib/error-reports';

/** Written in by the bundler (scripts/build-reporter.mjs). */
declare const __ERROR_REPORTS__: { dsn: string; release: string | null; tunnel: string };

/** One uncaught error as the boot script held it, with where it happened. */
export type HeldError = { error: unknown; page: string; tool: string | null };

/** What the boot script shares with this chunk (see error-reports-boot-script.ts). */
export type BootState = {
  held: HeldError[];
  /** False once the person has switched reports off, or in an automated browser. */
  allowed(): boolean;
  /** Set here: from now on the boot script hands each new error straight over. */
  send?: (item: HeldError) => void;
};

const config = __ERROR_REPORTS__;

export function start(state: BootState): void {
  if (state.send) return;
  const gate = createReportGate();

  const client = new BrowserClient({
    dsn: config.dsn,
    release: config.release ?? undefined,
    tunnel: config.tunnel,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    // No integrations: none of the defaults that watch what a person does.
    integrations: [],
    maxBreadcrumbs: 0,
    sendClientReports: false,
    attachStacktrace: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    },
    beforeSend(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
      const context = hint.data as ReportContext | undefined;
      if (!context || !state.allowed() || !navigator.onLine) return null;
      const clean = scrubEvent(event as unknown as IncomingEvent, context);
      if (!clean || !gate.admit(reportKey(clean))) return null;
      // The library's type is wider than what is sent; what is sent is `clean`.
      return clean as unknown as ErrorEvent;
    },
  });
  const scope = new Scope();
  scope.setClient(client);
  client.init();

  const send = (item: HeldError) => {
    // Nothing is kept for later: offline, or switched off, means not sent.
    if (isExpectedFailure(item.error) || !state.allowed() || !navigator.onLine) return;
    // An error from a script that is not one of the site's own (an
    // extension's, another site's, a blob's) is not reported at all.
    if (!stackIsOwn(item.error, location.origin)) return;
    const context: ReportContext = {
      origin: location.origin,
      page: item.page,
      tool: item.tool,
      release: config.release,
    };
    scope.captureException(item.error, { data: context });
  };
  state.send = send;
  for (const item of state.held.splice(0)) send(item);
}
