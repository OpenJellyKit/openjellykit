'use client';

import { cx } from '@/lib/cx';
import type { Readout as ReadoutData } from '@/lib/readout';
import { Notice } from './feedback';

// Apart from Readout.tsx so that a tool showing only a status line does not carry the whole
// readout (its tables, diff marks, copy and CSV actions: about 2.5 KB gzip).
/**
 * A result's summary in a live region that stays mounted while results come
 * and go, so the first verdict after an empty or error state is announced too.
 * Render it in every state (with no summary while there is no result) just
 * above the Readout, which is then given its data without the summary.
 * `fallback` is announced, unseen, when a result has no summary.
 */
export function ReadoutStatus({
  summary,
  fallback,
  className,
}: {
  summary?: ReadoutData['summary'];
  fallback?: string;
  className?: string;
}) {
  return (
    <div role="status" className={cx(summary && 'mb-5', className)}>
      {summary ? (
        <Notice tone={summary.tone}>{summary.text}</Notice>
      ) : fallback ? (
        <span className="sr-only">{fallback}</span>
      ) : null}
    </div>
  );
}
