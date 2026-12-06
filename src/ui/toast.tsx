'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { cx } from '@/lib/cx';
import { onSaveFailure } from '@/lib/storage';

type ToastTone = 'neutral' | 'ok' | 'danger';
type ToastAction = { label: string; run: () => void };
type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  leaving?: boolean;
};

let items: readonly ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const EMPTY: readonly ToastItem[] = [];

function emit() {
  for (const listener of listeners) listener();
}

function remove(id: number) {
  items = items.filter((item) => item.id !== id);
  emit();
}

/**
 * How long the sink takes: `--motion-quick`. Written out because every page
 * carries this module and the table of times (`DURATION`) is fetched only when
 * something moves; a test holds the two together.
 */
export const SINK_MS = 120;

/**
 * A toast sinks away, in less time than it took to rise, and is then removed.
 * With motion off the stylesheet makes the sink instant, so it is gone from
 * sight at once and from the page a moment later.
 */
function dismiss(id: number) {
  if (!items.some((item) => item.id === id && !item.leaving)) return;
  items = items.map((item) => (item.id === id ? { ...item, leaving: true } : item));
  emit();
  window.setTimeout(() => remove(id), SINK_MS);
}

/**
 * Shows a brief confirmation at the bottom of the screen and announces it to
 * screen readers. Callable from anywhere on the client:
 *
 *   toast('Copied to clipboard');
 *   toast('Could not read that file', { tone: 'danger' });
 *
 * Use it for the outcome of an action. Results and errors that people need to
 * read belong in the page, not in a toast. `action` adds one button (Undo, or
 * a next step); give such a toast longer on screen, and never make the button
 * the only way to do something.
 */
export function toast(
  message: string,
  options: { tone?: ToastTone; durationMs?: number; action?: ToastAction } = {},
): void {
  if (typeof window === 'undefined') return;
  const id = nextId++;
  const item: ToastItem = { id, message, tone: options.tone ?? 'neutral' };
  if (options.action) item.action = options.action;
  items = [...items.slice(-2), item];
  emit();
  window.setTimeout(() => dismiss(id), options.durationMs ?? 3200);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Rendered once in the root layout, which passes the words (`s.notSaved` from
 * src/strings/ui/storage.ts) so that the table stays out of every page's script.
 */
export function Toaster({ notSaved }: { notSaved: string }) {
  // Favorites, recent tools, settings and tool preferences all save quietly,
  // so the one time in a visit the browser refuses, the person is told here.
  useEffect(
    () => onSaveFailure(() => toast(notSaved, { tone: 'danger', durationMs: 8000 })),
    [notSaved],
  );
  const current = useSyncExternalStore(
    subscribe,
    () => items,
    () => EMPTY,
  );
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      {current.map((item) => (
        <div
          key={item.id}
          aria-hidden={item.leaving || undefined}
          inert={item.leaving || undefined}
          className={cx(
            'flex max-w-sm items-center gap-2 rounded-md border px-3.5 py-2 text-sm font-medium shadow-pop',
            item.leaving ? 'pointer-events-none animate-sink' : 'pointer-events-auto animate-rise',
            item.tone === 'danger'
              ? 'border-danger/40 bg-danger-soft text-ink'
              : 'border-line-strong bg-ink text-canvas',
          )}
        >
          {item.tone === 'ok' ? (
            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
          ) : null}
          <span>{item.message}</span>
          {item.action ? (
            <button
              type="button"
              className="-mr-1.5 rounded-sm px-1.5 underline underline-offset-2"
              onClick={() => {
                if (item.leaving) return;
                item.action?.run();
                dismiss(item.id);
              }}
            >
              {item.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
