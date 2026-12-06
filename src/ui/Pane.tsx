import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

export type PaneProps = {
  /** Short title in the pane's header bar. Also its accessible name. */
  title: string;
  /** Buttons on the right of the header. */
  actions?: ReactNode;
  /** Status line under the body: counts, sizes, hints. */
  footer?: ReactNode;
  /** Remove body padding so a textarea, table or canvas can sit edge to edge. */
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
};

/**
 * The basic container of a tool: a bordered surface with a compact header bar
 * and an optional status line, like a panel in an editor.
 */
export function Pane({
  title,
  actions,
  footer,
  flush,
  className,
  bodyClassName,
  children,
}: PaneProps) {
  return (
    <section
      aria-label={title}
      className={cx(
        'flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-lift',
        className,
      )}
    >
      <header className="flex min-h-10 items-center justify-between gap-2 border-b border-line bg-sunken/60 py-1 pr-1.5 pl-3">
        <h3 className="label-caps min-w-0 truncate">{title}</h3>
        {actions ? <div className="flex shrink-0 items-center gap-0.5">{actions}</div> : null}
      </header>
      <div className={cx('min-h-0 flex-1', !flush && 'p-4', bodyClassName)}>{children}</div>
      {footer ? (
        <footer className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-1.5 font-mono text-2xs text-ink-faint tabular">
          {footer}
        </footer>
      ) : null}
    </section>
  );
}

/** A plain bordered surface for grouping controls. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cx('rounded-lg border border-line bg-surface p-4 shadow-lift', className)}>
      {children}
    </div>
  );
}

/** The outer wrapper every shell uses. Gives tools consistent vertical rhythm. */
export function ToolLayout({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div data-tool-layout="" className={cx('flex flex-col gap-4', className)}>
      {children}
    </div>
  );
}
