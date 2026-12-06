import { CircleAlert, CircleCheck, Info, RotateCcw, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { canRetry, describeError } from '@/lib/errors';
import { Button } from './Button';
import { s } from '@/strings/ui/feedback';
import type { Tone } from '@/lib/readout';

const TONE_STYLES: Record<Tone, string> = {
  neutral: 'border-line bg-sunken text-ink-soft',
  info: 'border-accent-line bg-accent-soft text-ink',
  ok: 'border-ok/30 bg-ok-soft text-ink',
  warn: 'border-warn/35 bg-warn-soft text-ink',
  danger: 'border-danger/35 bg-danger-soft text-ink',
};

const TONE_ICON_COLOR: Record<Tone, string> = {
  neutral: 'text-ink-faint',
  info: 'text-accent-text',
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
};

function ToneIcon({ tone }: { tone: Tone }) {
  const className = cx('mt-0.5 size-4 shrink-0', TONE_ICON_COLOR[tone]);
  if (tone === 'ok') return <CircleCheck aria-hidden="true" className={className} />;
  if (tone === 'warn') return <TriangleAlert aria-hidden="true" className={className} />;
  if (tone === 'danger') return <CircleAlert aria-hidden="true" className={className} />;
  return <Info aria-hidden="true" className={className} />;
}

export type NoticeProps = {
  tone?: Tone;
  title?: string;
  /** Buttons or links placed under the text. */
  actions?: ReactNode;
  /**
   * `alert` interrupts screen readers (errors); `status` waits its turn
   * (results, progress). Leave unset for static guidance.
   */
  role?: 'alert' | 'status';
  className?: string;
  children?: ReactNode;
};

/** An inline message: guidance, a warning, an error. */
export function Notice({
  tone = 'neutral',
  title,
  actions,
  role,
  className,
  children,
}: NoticeProps) {
  return (
    <div
      role={role}
      className={cx(
        'flex gap-2.5 rounded-md border px-3 py-2.5 text-sm',
        // A notice with a role is news: it arrives. Static guidance is simply there.
        role && 'animate-fade',
        TONE_STYLES[tone],
        className,
      )}
    >
      <ToneIcon tone={tone} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? (
          <div className={cx('break-words text-ink-soft', title && 'mt-0.5')}>{children}</div>
        ) : null}
        {actions ? <div className="mt-2 flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

/**
 * The standard way to show a failure. Pass whatever was thrown. Give `onRetry` where the same run
 * can be started again: an error that says trying again may work (an engine not yet downloaded,
 * offline) then carries a "Try again" button.
 */
export function ErrorNotice({
  error,
  actions,
  onRetry,
  className,
}: {
  error: unknown;
  actions?: ReactNode;
  onRetry?: () => void;
  className?: string;
}) {
  const { message, detail } = describeError(error);
  const retry =
    onRetry && canRetry(error) ? (
      <Button size="sm" icon={<RotateCcw aria-hidden="true" />} onClick={onRetry}>
        {s.tryAgain}
      </Button>
    ) : null;
  return (
    <Notice
      tone="danger"
      role="alert"
      title={message}
      actions={
        retry || actions ? (
          <>
            {retry}
            {actions}
          </>
        ) : undefined
      }
      className={className}
    >
      {detail ? <span className="font-mono text-xs">{detail}</span> : null}
    </Notice>
  );
}

export type EmptyStateProps = {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

/** Placeholder for a region that has nothing to show yet. */
export function EmptyState({ icon, title, children, actions, className }: EmptyStateProps) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center',
        className,
      )}
    >
      {icon ? <div className="mb-1 text-ink-faint [&>svg]:size-6">{icon}</div> : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {children ? <p className="max-w-sm text-[13px] text-ink-faint">{children}</p> : null}
      {actions ? <div className="mt-3 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center gap-1 rounded-sm border px-1.5 font-mono text-2xs tracking-wide uppercase',
        TONE_STYLES[tone],
        tone !== 'neutral' && TONE_ICON_COLOR[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export { Kbd, Spinner } from './primitives';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-md bg-sunken', className)} />;
}
