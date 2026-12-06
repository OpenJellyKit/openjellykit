import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

/*
 * The smallest pieces of the kit, with no dependencies of their own. The site
 * chrome uses them on every page, so they are kept apart from feedback.tsx and
 * its icons. Tools import them from '@/ui' as before.
 */

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd
      translate="no"
      className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-line-strong bg-surface px-1 font-mono text-2xs text-ink-soft shadow-cap"
    >
      {children}
    </kbd>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-block size-4 animate-spin rounded-full border-2 border-line-strong border-t-accent',
        className,
      )}
    />
  );
}
