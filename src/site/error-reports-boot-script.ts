/**
 * The part of the boot script that notices uncaught errors, in builds that
 * report them. Import it only from server components: it is text in the HTML,
 * not code in any bundle, so a page on which nothing goes wrong carries no
 * reporting code at all.
 *
 * It listens for `error` and `unhandledrejection` and holds the first few in
 * memory. Only once one has happened does it fetch the reporting chunk
 * (src/site/error-reporter.ts, bundled on its own) with import(), and hand it
 * what it held. It records nothing, and never fetches the chunk, when the
 * person has switched reports off in Settings, in an automated browser, or
 * while offline; and nothing is kept for later.
 *
 * Keep the shape of `state` in step with `BootState` in error-reporter.ts.
 */

import { code } from '@/lib/strings';
import { MAX_REPORTS } from '@/lib/error-reports';
import { storageKey } from '@/lib/storage';
import { ERROR_REPORTS_SETTING, ERROR_REPORTS_STATE } from './error-reports-setting';

export function errorReportsBootScript(reporterSrc: string): string {
  return code`(function () {
  var held = [];
  var seen = Object.create(null);
  var count = 0;
  var loading = false;
  var state = {
    held: held,
    allowed: function () {
      try {
        if (navigator.webdriver) return false;
        return JSON.parse(localStorage.getItem(${JSON.stringify(storageKey(ERROR_REPORTS_SETTING))})) !== 'off';
      } catch (error) {
        return true;
      }
    },
  };
  function keep(error) {
    // The listener itself must never become a second error.
    try { hold(error); } catch (ignored) {}
  }
  function hold(error) {
    // Only an Error from script can be traced to a line; a ToolError is an
    // expected failure, written for the person, and is never reported.
    if (!error || typeof error.stack !== 'string' || error.name === 'ToolError') return;
    // The same error from the same place is one report, however often it happens.
    var key = error.name + ':' + error.message + ' ' + error.stack;
    if (seen[key] || count >= ${MAX_REPORTS} || !navigator.onLine || !state.allowed()) return;
    seen[key] = true;
    count += 1;
    var tool = document.querySelector('[data-tool]');
    var item = { error: error, page: location.href, tool: tool && tool.getAttribute('data-tool') };
    if (state.send) return state.send(item);
    held.push(item);
    if (loading) return;
    loading = true;
    import(${JSON.stringify(reporterSrc)}).then(
      function (reporter) { reporter.start(state); },
      function () {}
    );
  }
  // An error boundary that caught an error hands it over here (reportCaughtError).
  state.report = keep;
  window.addEventListener('error', function (event) { keep(event.error); });
  window.addEventListener('unhandledrejection', function (event) { keep(event.reason); });
  window[${JSON.stringify(ERROR_REPORTS_STATE)}] = state;
})();`;
}
