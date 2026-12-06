'use client';

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { s } from '@/strings/ui/result-loading';
import { Button } from './Button';
import { Notice } from './feedback';
import type { ResultBarProps } from './ResultBar';

/*
 * The result bar is only needed once a tool has made something, so its code
 * is not part of what a tool page downloads to start with. It is fetched when
 * a result becomes likely and is there, as a rule, before the run finishes.
 */

let loaded: ComponentType<ResultBarProps> | null = null;
let loading: Promise<void> | null = null;

function load(): Promise<void> {
  loading ??= import('./ResultBar').then(
    (module) => {
      loaded = module.ResultBar;
    },
    () => {
      // Forgotten, so that the next attempt asks the network again.
      loading = null;
    },
  );
  return loading;
}

/**
 * Starts fetching the result bar's code. Call it when a result becomes
 * likely (a file was added, text was typed), never on mount: a page should
 * not pay for the bar before anyone has used the tool.
 */
export function preloadResultBar(): void {
  void load();
}

/** The first signs that a person is at the page: a pointer, a touch, a key, a scroll. */
const SIGNS_OF_A_PERSON = [
  'pointermove',
  'pointerdown',
  'touchstart',
  'keydown',
  'focusin',
  'wheel',
  'scroll',
] as const;

/*
 * Whether anyone has been seen at this page. Watched for the whole page and
 * not by one bar, because a bar can leave and come back (a preview that fails
 * and recovers): a sign given while it was away must still count.
 */
let personSeen = false;
let watching = false;
const waiting = new Set<() => void>();

function onSign() {
  personSeen = true;
  watching = false;
  for (const type of SIGNS_OF_A_PERSON) document.removeEventListener(type, onSign, true);
  for (const tell of [...waiting]) tell();
  waiting.clear();
}

/** Calls back at the first sign of a person. Returns how to stop waiting. */
function whenSomeoneIsHere(tell: () => void): () => void {
  // The browser's own record (`navigator.userActivation`) is not asked: it
  // carries over from the page the person came from, so it would fetch the
  // bar on arrival for everyone who followed a link here.
  if (personSeen) {
    tell();
    return () => undefined;
  }
  waiting.add(tell);
  if (!watching) {
    watching = true;
    for (const type of SIGNS_OF_A_PERSON) {
      document.addEventListener(type, onSign, { capture: true, passive: true });
    }
  }
  return () => {
    waiting.delete(tell);
  };
}

export type LazyResultBarProps = ResultBarProps & {
  /**
   * What stands in for the bar when a result is on the page before anyone has
   * touched it, such as a generator's first output. Give the plain ways out
   * (a save button, a copy button) so the result is never without them, inside
   * a `StandingResult`, which holds the place the bar will take.
   */
  fallback?: ReactNode;
};

/**
 * `ResultBar`, fetched on demand. Takes the same props. Shells use this; a
 * custom layout should too, with `preloadResultBar()` when input arrives.
 *
 * When the code is fetched:
 *
 *   it was asked for already (`preloadResultBar`)   at once; it is usually there
 *   a run is in progress                            at once
 *   a result is simply there, with nobody at the    at the first sign of a person;
 *   page yet (a generator's output on arrival)      `fallback` is shown until then
 *   somebody has already been seen at the page      at once
 *
 * If the code cannot be fetched (the connection dropped at that moment), it
 * says so and offers to try again, rather than leaving a result with no way
 * to save it.
 */
export function LazyResultBar({ fallback = null, ...props }: LazyResultBarProps) {
  const [Bar, setBar] = useState<ComponentType<ResultBarProps> | null>(() => loaded);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [started, setStarted] = useState(() => loading !== null || personSeen);
  // A run can start and finish while the code is still on its way.
  const [sawWork, setSawWork] = useState(false);
  const working = props.status === 'working';
  if (!Bar && !sawWork && working) setSawWork(true);
  const fetchNow = started || working || sawWork || attempt > 0;

  useEffect(() => {
    if (Bar) return;
    if (!fetchNow) return whenSomeoneIsHere(() => setStarted(true));
    let current = true;
    void load().then(() => {
      if (!current) return;
      if (loaded) setBar(() => loaded);
      else setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [Bar, fetchNow, attempt]);

  if (Bar) return <Bar {...props} finishedBeforeMount={sawWork} />;
  if (failed) {
    return (
      <Notice
        tone="warn"
        role="alert"
        title={s.loadFailed}
        actions={
          <Button
            size="md"
            className="max-sm:h-11 pointer-coarse:h-11"
            onClick={() => {
              setFailed(false);
              setAttempt((count) => count + 1);
            }}
          >
            {s.tryAgain}
          </Button>
        }
      >
        {s.loadFailedDetail}
      </Notice>
    );
  }
  return fetchNow ? null : fallback;
}
