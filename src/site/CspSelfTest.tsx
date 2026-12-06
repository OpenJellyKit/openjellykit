'use client';

import { useState } from 'react';
import { code } from '@/lib/strings';
import { buttonClass } from '@/ui/Button';
import { CSP_TEST_URL } from './csp-test';
import { s } from '@/strings/site/verify';

const TEST_CALL = code`fetch('${CSP_TEST_URL}')`;

type Outcome =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'blocked'; directive: string; blockedUri: string; message: string }
  | { status: 'failed'; message: string }
  | { status: 'allowed' };

/**
 * Tries to fetch an address on another origin and reports what the browser did. With the
 * site's content security policy in force (connect-src 'self' blob: data:), the browser refuses
 * the request before it is sent and fires a securitypolicyviolation event, which this reads to
 * show the rule that stopped it. Nothing is sent anywhere: a refused request never leaves the tab.
 */
export function CspSelfTest() {
  const [outcome, setOutcome] = useState<Outcome>({ status: 'idle' });

  async function run() {
    setOutcome({ status: 'running' });
    const origin = new URL(CSP_TEST_URL).origin;
    let violation: SecurityPolicyViolationEvent | null = null;
    const onViolation = (event: SecurityPolicyViolationEvent) => {
      if (event.blockedURI.startsWith(origin)) violation = event;
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    try {
      await fetch(CSP_TEST_URL, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' });
      setOutcome({ status: 'allowed' });
    } catch (error) {
      // The violation event is queued as a task; give it a moment to arrive.
      await new Promise((resolve) => setTimeout(resolve, 100));
      const message = error instanceof Error ? error.message : String(error);
      const seen = violation as SecurityPolicyViolationEvent | null;
      setOutcome(
        seen
          ? {
              status: 'blocked',
              directive: seen.effectiveDirective || seen.violatedDirective || 'connect-src',
              blockedUri: seen.blockedURI,
              message,
            }
          : { status: 'failed', message },
      );
    } finally {
      document.removeEventListener('securitypolicyviolation', onViolation);
    }
  }

  const busy = outcome.status === 'running';
  return (
    <div
      className="my-6 rounded-lg border border-line bg-surface p-5 shadow-lift"
      data-csp-test={outcome.status}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={busy}
          className={buttonClass('primary', 'md')}
          data-testid="csp-self-test"
        >
          {busy ? s.running : outcome.status === 'idle' ? s.runTest : s.runAgain}
        </button>
        <code className="text-[13px] break-all text-ink-soft">{TEST_CALL}</code>
      </div>
      <div role="status" aria-live="polite" className="mt-4 text-[15px] leading-relaxed">
        {outcome.status === 'idle' || outcome.status === 'running' ? (
          <p className="text-ink-soft">{s.idle(new URL(CSP_TEST_URL).host)}</p>
        ) : null}
        {outcome.status === 'blocked' ? (
          <>
            <p className="font-semibold text-ink">{s.blockedTitle}</p>
            <p className="mt-1 text-ink-soft">{s.blockedBody(outcome.directive)}</p>
            <p className="mt-2 font-mono text-[13px] break-all text-ink-soft">
              {s.blockedUri(outcome.blockedUri)}
            </p>
            <p className="font-mono text-[13px] break-all text-ink-faint">
              {s.errorMessage(outcome.message)}
            </p>
          </>
        ) : null}
        {outcome.status === 'failed' ? (
          <>
            <p className="font-semibold text-ink">{s.failedTitle}</p>
            <p className="mt-1 text-ink-soft">{s.failedBody}</p>
            <p className="mt-2 font-mono text-[13px] break-all text-ink-faint">
              {s.errorMessage(outcome.message)}
            </p>
          </>
        ) : null}
        {outcome.status === 'allowed' ? (
          <>
            <p className="font-semibold text-danger">{s.allowedTitle}</p>
            <p className="mt-1 text-ink-soft">{s.allowedBody}</p>
          </>
        ) : null}
      </div>
    </div>
  );
}
