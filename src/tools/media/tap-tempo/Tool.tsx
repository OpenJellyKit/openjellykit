'use client';

import { Hand, RotateCcw } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { NO_TAPS, addTap, hasLapsed, resetMs, tapReadout, tapTime, type TapSeries } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

/** The key that taps from anywhere on the page, unless focus is in a text field. */
const TAP_KEY = 't';

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/*
 * The calculator shell keeps the two options in the address and shows the
 * readout; the taps themselves live here. Every tap is timed by its event's
 * own time stamp, on the clock of performance.now(), which never jumps when
 * the wall clock is set.
 */
export default function TapTempo() {
  const [series, setSeries] = useState<TapSeries>(NO_TAPS);
  const [lapsed, setLapsed] = useState(false);
  const pause = useRef(resetMs({ resetAfter: 2 }));
  const lastKeyTap = useRef(-Infinity);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const tap = useCallback((stamp: number) => {
    const at = tapTime(stamp, performance.now());
    setLapsed(false);
    setSeries((current) => addTap(current, at, pause.current));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLapsed(true), pause.current + 1);
  }, []);

  const restart = useCallback(() => {
    clearTimeout(timer.current);
    setLapsed(false);
    setSeries(NO_TAPS);
  }, []);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key.toLowerCase() !== TAP_KEY) return;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.defaultPrevented || isEditable(event.target)) return;
      tap(event.timeStamp);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(timer.current);
    };
  }, [tap]);

  // Space and Enter are taken on key down, when the beat is struck, and a held key counts once.
  function onButtonKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat) return;
    lastKeyTap.current = performance.now();
    tap(event.timeStamp);
  }

  function onButtonKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === ' ') event.preventDefault();
  }

  function onButtonClick(event: MouseEvent<HTMLButtonElement>) {
    // A click the browser makes from a key already handled above is not a second tap.
    if (event.detail === 0 && performance.now() - lastKeyTap.current < 1000) return;
    tap(event.timeStamp);
  }

  const compute = useCallback(
    (values: Inputs) => {
      pause.current = resetMs(values);
      const stillLapsed = lapsed || hasLapsed(series, performance.now(), pause.current);
      return tapReadout(series, values, stillLapsed && series.count > 0);
    },
    [series, lapsed],
  );

  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={compute}
      formExtra={() => (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {/* touch-manipulation: quick taps are beats, not a double tap to zoom. */}
            <Button
              variant="primary"
              size="lg"
              className="min-w-40 grow touch-manipulation"
              icon={<Hand aria-hidden="true" />}
              onKeyDown={onButtonKey}
              onKeyUp={onButtonKeyUp}
              onClick={onButtonClick}
              aria-describedby="tap-tempo-keys"
            >
              {s.tap}
            </Button>
            <Button
              size="lg"
              icon={<RotateCcw aria-hidden="true" />}
              onClick={restart}
              disabled={series.count === 0}
            >
              {s.reset}
            </Button>
          </div>
          <p id="tap-tempo-keys" className="text-sm text-ink-soft">
            {s.keyHint}
          </p>
        </div>
      )}
    />
  );
}
