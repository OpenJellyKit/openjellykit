'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { motionAllowed } from '@/lib/motion';
import { SINK_MS } from '@/ui/toast';
import {
  recordStarPromptOutcome,
  STAR_PROMPT_DURATION_MS,
  type StarPromptOutcome,
} from './star-prompt-storage';

export type StarPromptWords = {
  regionLabel: string;
  badge: string;
  title: string;
  body: string;
  starOnGitHub: string;
  starTitle: string;
  dismiss: string;
};

export type StarPromptProps = {
  repoUrl: string;
  githubIcon: ReactNode;
  starIcon: ReactNode;
  closeIcon: ReactNode;
  words: StarPromptWords;
  onClose: () => void;
  /** Overridable for tests; defaults to STAR_PROMPT_DURATION_MS. */
  durationMs?: number;
};

/** Maximum per-frame countdown step so heavy local work cannot drain the timer in one tick. */
const MAX_FRAME_DELTA_MS = 100;

/**
 * Floating, dismissible GitHub Star prompt.
 *
 * Loaded lazily after a polite landing delay (see StarPromptMount in
 * ThemeControls.tsx) so it adds zero weight to initial route scripts. Auto-
 * dismisses after `durationMs` of visible, unpaused time, pausing on mouse
 * hover, keyboard focus, or backgrounded tabs.
 */
export default function StarPrompt({
  repoUrl,
  githubIcon,
  starIcon,
  closeIcon,
  words,
  onClose,
  durationMs = STAR_PROMPT_DURATION_MS,
}: StarPromptProps) {
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [animated, setAnimated] = useState(() => motionAllowed());
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);
  const closedRef = useRef(false);
  const remainingRef = useRef(durationMs);
  const barRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const deferTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const startLeaving = useCallback(() => {
    setLeaving(true);
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      onCloseRef.current();
    }, SINK_MS);
  }, []);

  const close = useCallback(
    (outcome: StarPromptOutcome, options: { defer?: boolean } = {}) => {
      if (closedRef.current) return;
      closedRef.current = true;
      recordStarPromptOutcome(outcome);
      if (options.defer) {
        // Let the native <a> click complete before marking the region inert.
        deferTimerRef.current = window.setTimeout(() => {
          deferTimerRef.current = null;
          startLeaving();
        }, 0);
        return;
      }
      startLeaving();
    },
    [startLeaving],
  );

  useEffect(() => {
    return () => {
      if (deferTimerRef.current !== null) window.clearTimeout(deferTimerRef.current);
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Re-evaluate reduced-motion preference if either Settings or the OS setting flips while shown.
  useEffect(() => {
    const sync = () => setAnimated(motionAllowed());
    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(sync);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-motion'],
      });
    }
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    media?.addEventListener?.('change', sync);
    return () => {
      observer?.disconnect();
      media?.removeEventListener?.('change', sync);
    };
  }, []);

  const syncBar = useCallback(() => {
    if (!barRef.current) return;
    const ratio = durationMs > 0 ? Math.max(0, Math.min(1, remainingRef.current / durationMs)) : 0;
    barRef.current.style.transform = `scaleX(${ratio})`;
  }, [durationMs]);

  // Keep the bar aligned with remaining time whenever it mounts or reduced-motion toggles off.
  useEffect(() => {
    if (animated) syncBar();
  }, [animated, syncBar]);

  const syncPaused = useCallback(() => {
    setPaused(hoveredRef.current || focusedRef.current);
  }, []);

  useEffect(() => {
    if (leaving || paused || tabHidden) return;
    if (remainingRef.current <= 0) {
      close('seen');
      return;
    }

    if (!animated) {
      const startedAt = performance.now();
      const id = window.setTimeout(() => {
        remainingRef.current = 0;
        close('seen');
      }, remainingRef.current);
      return () => {
        window.clearTimeout(id);
        remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - startedAt));
      };
    }

    let rafId = 0;
    let last = performance.now();
    syncBar();
    const tick = (now: number) => {
      const delta = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, now - last));
      last = now;
      remainingRef.current = Math.max(0, remainingRef.current - delta);
      syncBar();
      if (remainingRef.current <= 0) {
        close('seen');
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [animated, close, leaving, paused, syncBar, tabHidden]);

  return (
    <aside
      aria-label={words.regionLabel}
      aria-hidden={leaving || undefined}
      inert={leaving || undefined}
      data-star-prompt=""
      onPointerEnter={(event) => {
        // Touch taps fire pointerenter without a matching pointerleave; only pause for hover mice.
        if (event.pointerType !== 'mouse') return;
        hoveredRef.current = true;
        syncPaused();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'mouse') return;
        hoveredRef.current = false;
        syncPaused();
      }}
      onFocus={() => {
        focusedRef.current = true;
        syncPaused();
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        focusedRef.current = false;
        syncPaused();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close('dismissed');
        }
      }}
      className={cx(
        'fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 rounded-xl border border-line-strong bg-surface/95 shadow-pop inset-shadow-lit backdrop-blur-md sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[22.5rem] print:hidden dragging:pointer-events-none dragging:opacity-0',
        leaving ? 'pointer-events-none animate-sink' : 'animate-rise',
      )}
    >
      <div className="p-3.5 pb-2.5 sm:p-4 sm:pb-3">
        <div className="flex items-start gap-3">
          <div className="relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent-line bg-accent-soft text-accent-text shadow-lift inset-shadow-lit">
            <span className="flex [&>svg]:size-5">{githubIcon}</span>
            <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full border border-surface bg-accent text-on-accent [&>svg]:size-2.5 [&>svg]:fill-current [&>svg]:stroke-none">
              {starIcon}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-2xs font-medium tracking-[0.08em] text-accent-text uppercase max-sm:hidden">
                  {words.badge}
                </p>
                <p className="text-sm font-semibold tracking-tight text-ink sm:mt-0.5">
                  {words.title}
                </p>
              </div>
              <button
                type="button"
                aria-label={words.dismiss}
                title={words.dismiss}
                onClick={() => close('dismissed')}
                className="-mt-1 -mr-1.5 flex size-8 shrink-0 press-small items-center justify-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink touch:size-10 [&>svg]:size-4"
              >
                {closeIcon}
              </button>
            </div>
            <p className="mt-1 text-[13px] leading-snug text-pretty text-ink-soft">{words.body}</p>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <a
            href={repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={words.starTitle}
            onClick={() => close('starred', { defer: true })}
            onAuxClick={(event) => {
              if (event.button === 1) close('starred', { defer: true });
            }}
            className="inline-flex h-9 flex-1 press items-center justify-center gap-1.5 rounded-md bg-accent px-3.5 text-[13px] font-medium text-on-accent shadow-lift inset-shadow-key hover:bg-accent-strong"
          >
            <span className="flex [&>svg]:size-3.5 [&>svg]:fill-current [&>svg]:stroke-none">
              {starIcon}
            </span>
            <span>{words.starOnGitHub}</span>
          </a>
        </div>
      </div>

      {animated ? (
        <div
          aria-hidden="true"
          className="mx-3.5 mb-2.5 h-0.5 overflow-hidden rounded-full bg-line/60 sm:mx-4 sm:mb-3"
        >
          <div ref={barRef} className="h-full w-full origin-left bg-accent" />
        </div>
      ) : null}
    </aside>
  );
}
