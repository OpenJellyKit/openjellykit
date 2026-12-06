import type { ReactNode } from 'react';
import { code } from '@/lib/strings';

export type StandingResultProps = {
  /** The same headline the bar will show. */
  headline: string;
  /** The rest of that sentence, as the bar sets it apart. */
  detail?: string;
  /** The name the bar will show under the headline: a file's name. Leave out for figures. */
  name?: string;
  /** The plain ways out: a save button, a copy button. */
  children: ReactNode;
};

/**
 * What stands where the result bar will be, for a result that is on the page
 * before anyone has touched it: the plain ways out, in the bar's own box,
 * under the same headline and file name, taking up the room the bar will
 * take. When the bar's code arrives, nothing under it moves, so a pointer
 * already on its way to something below does not miss.
 *
 * Give it to `LazyResultBar` as `fallback`. It is kept apart from the bar and
 * from its loader so that a page pays for it only if it can show one.
 */
export function StandingResult({ headline, detail, name, children }: StandingResultProps) {
  return (
    <div
      data-result-standing=""
      className="rounded-lg border border-accent-line bg-surface p-3 shadow-lift sm:p-4"
    >
      <div className="flex items-start gap-2.5">
        <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-px size-5 shrink-0 text-ok">
          <circle cx="10" cy="10" r="10" fill="currentColor" opacity="0.16" />
          <path
            d="M5.8 10.4l2.8 2.8 5.6-5.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-snug font-semibold text-ink">
            {headline}
            {detail ? (
              <span className="font-normal text-ink-soft">{code` · ${detail}`}</span>
            ) : null}
          </p>
          {name !== undefined ? (
            <p className="mt-0.5 flex min-h-5 items-center text-sm font-medium break-all text-ink max-sm:min-h-8 pointer-coarse:min-h-8">
              {name}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 max-sm:[&_button]:h-12 max-sm:[&_button]:flex-1">
        {children}
      </div>
    </div>
  );
}
