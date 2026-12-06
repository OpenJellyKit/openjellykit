'use client';

import { useState } from 'react';

/**
 * A brief mark over its positioned parent whenever `value` changes after the
 * first render: "this figure just changed". The figure itself updates at
 * once; the mark only fades away afterwards, so nothing waits for it. It
 * restarts on every change, so a value that keeps changing stays marked and
 * the fade begins when it comes to rest.
 *
 * The parent needs `relative isolate`; the mark sits behind its content.
 */
export function ChangeMark({ value }: { value: string }) {
  const [seen, setSeen] = useState({ value, changes: 0 });
  if (seen.value !== value) setSeen({ value, changes: seen.changes + 1 });
  if (seen.changes === 0) return null;
  return (
    <span
      key={seen.changes}
      aria-hidden="true"
      data-change-mark
      className="pointer-events-none absolute inset-0 -z-10 animate-highlight bg-accent-soft opacity-0"
    />
  );
}
