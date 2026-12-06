'use client';

import { Keyboard, RotateCcw, Shuffle } from 'lucide-react';
import { type SyntheticEvent, useEffect, useMemo, useRef, useState } from 'react';
import { secureRandomInt } from '@/engines/secure-random';
import { cx } from '@/lib/cx';
import {
  Button,
  Card,
  EmptyState,
  FieldsForm,
  Pane,
  Readout,
  TextArea,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  buildText,
  clampTyped,
  keysTyped,
  passages,
  practiceText,
  resultReadout,
  score,
  type Score,
  segmentsOf,
  wordsFor,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A timer and a typing box, which no shell provides. The clock starts on the
 * first key and stops when the time is up or the text is finished. Results
 * are kept in component state only, for this visit.
 */

type Run = {
  /** The text and duration the run belongs to; a change starts a new run. */
  key: string;
  typed: string;
  keys: number;
  mistakes: number;
  startedAt: number | null;
  finished: Score | null;
};

const fresh = (key: string): Run => ({
  key,
  typed: '',
  keys: 0,
  mistakes: 0,
  startedAt: null,
  finished: null,
});

const STATE_CLASS = {
  correct: 'text-ink',
  wrong: 'rounded-sm bg-danger-soft text-danger underline decoration-2 underline-offset-4',
  pending: 'text-ink-faint',
} as const;

function stopTransfer(event: SyntheticEvent) {
  event.preventDefault();
}

export default function TypingSpeedTest() {
  const { values, set } = useFieldValues(fields);
  const durationMs = Number(values.duration) * 1000;
  const [start, setStart] = useState(() => secureRandomInt(passages().length));
  const target = useMemo(
    () =>
      values.source === 'custom'
        ? practiceText(values.customText)
        : buildText(passages(), start, wordsFor(durationMs / 1000)),
    [values.source, values.customText, start, durationMs],
  );
  const key = `${durationMs}:${target}`;

  const [run, setRun] = useState<Run>(() => fresh(key));
  const [history, setHistory] = useState<Score[]>([]);
  const [now, setNow] = useState(0);
  const latest = useRef<Run>(run);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const active = run.key === key ? run : fresh(key);

  function commit(next: Run) {
    latest.current = next;
    setRun(next);
  }

  function finish(state: Run, at: number) {
    const elapsed = state.startedAt === null ? 0 : Math.min(at - state.startedAt, durationMs);
    const result = score({ ...state, target, elapsedMs: elapsed });
    commit({ ...state, finished: result });
    setHistory((runs) => [...runs, result]);
  }

  function onType(value: string) {
    if (active.finished || !target) return;
    const typed = clampTyped(value, target);
    const added = keysTyped(active.typed, typed, target);
    const at = performance.now();
    const next: Run = {
      ...active,
      typed,
      keys: active.keys + added.keys,
      mistakes: active.mistakes + added.mistakes,
      startedAt: active.startedAt ?? (typed ? at : null),
    };
    if (next.startedAt !== null && Array.from(typed).length >= Array.from(target).length) {
      finish(next, at);
    } else {
      commit(next);
    }
  }

  const running = active.startedAt !== null && active.finished === null;
  const startedAt = active.startedAt;
  useEffect(() => {
    if (!running || startedAt === null) return;
    const timer = setInterval(() => {
      const at = performance.now();
      setNow(at);
      const state = latest.current;
      if (at - startedAt >= durationMs && state.key === key && state.finished === null) {
        finish(state, at);
      }
    }, 200);
    return () => clearInterval(timer);
    // finish reads only values that are part of `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, startedAt, durationMs, key]);

  // Keep the next character in view as the text scrolls.
  const typedLength = active.typed.length;
  useEffect(() => {
    const box = textRef.current;
    const caret = caretRef.current;
    if (!box || !caret) return;
    const top = caret.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 32) {
      box.scrollTop = Math.max(0, top - 24);
    }
  }, [typedLength]);

  const elapsedMs = active.finished
    ? active.finished.seconds * 1000
    : startedAt === null
      ? 0
      : Math.min(Math.max(0, now - startedAt), durationMs);
  const live = score({ ...active, target, elapsedMs });
  const segments = useMemo(() => segmentsOf(target, active.typed), [target, active.typed]);

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon={<RotateCcw aria-hidden="true" />}
            onClick={() => commit(fresh(key))}
            disabled={active.typed === '' && !active.finished}
          >
            {s.restart}
          </Button>
          {values.source === 'passages' ? (
            <Button icon={<Shuffle aria-hidden="true" />} onClick={() => setStart((n) => n + 1)}>
              {s.newText}
            </Button>
          ) : null}
        </div>
      </Card>

      {target ? (
        <Pane
          title={s.targetTitle}
          footer={
            <dl className="flex flex-wrap gap-x-6 gap-y-1">
              <div className="flex gap-1.5">
                <dt>{s.timeLeft}</dt>
                <dd className="font-mono text-ink tabular">
                  {s.secondsLeft(Math.ceil((durationMs - elapsedMs) / 1000))}
                </dd>
              </div>
              <div className="flex gap-1.5">
                <dt>{s.wpmSoFar}</dt>
                <dd className="font-mono text-ink tabular">{s.wpm(live.netWpm)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>{s.accuracySoFar}</dt>
                <dd className="font-mono text-ink tabular">
                  {live.accuracy === null ? s.dash : s.percent(live.accuracy)}
                </dd>
              </div>
            </dl>
          }
        >
          <div
            ref={textRef}
            role="region"
            aria-label={s.targetLabel}
            // It scrolls, so it must be reachable from the keyboard.
            tabIndex={0}
            className="relative max-h-48 scrollbar-slim overflow-y-auto font-mono text-base leading-loose break-words sm:text-lg"
          >
            <p className="sr-only">{target}</p>
            <p aria-hidden="true">
              {segments.map((segment, i) => (
                <span
                  key={i}
                  ref={segment.current ? caretRef : undefined}
                  className={cx(
                    STATE_CLASS[segment.state],
                    segment.current &&
                      !active.finished &&
                      'rounded-sm bg-accent-soft underline decoration-accent-text decoration-2 underline-offset-4',
                  )}
                >
                  {segment.text}
                </span>
              ))}
            </p>
          </div>
          <TextArea
            className="mt-4"
            label={s.typingLabel}
            hint={s.typingHint}
            value={active.typed}
            onChange={onType}
            onPaste={stopTransfer}
            onDrop={stopTransfer}
            readOnly={active.finished !== null}
            placeholder={s.typingPlaceholder}
            rows={3}
          />
        </Pane>
      ) : (
        <Pane title={s.targetTitle}>
          <EmptyState icon={<Keyboard aria-hidden="true" />} title={s.ready}>
            {s.noCustomText}
          </EmptyState>
        </Pane>
      )}

      {active.finished ? (
        <Pane title={s.finishedTitle}>
          <Readout data={resultReadout(active.finished, history)} />
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
