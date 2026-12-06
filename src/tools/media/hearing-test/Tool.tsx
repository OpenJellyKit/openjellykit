'use client';

import { Check, Play, RotateCcw, Square, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSynth, probeOutput, type Playback } from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import {
  Button,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Readout,
  ReadoutStatus,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  HIGH_FROM,
  TEST_FREQUENCIES,
  answerWords,
  firstIndex,
  hearingReadout,
  hz,
  nextIndex,
  offeredFrequencies,
  toneSpec,
  type Answer,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: no shell plays sound. One tone at a time, played only on
 * a press, through the tone-synth engine; the answers stay in memory.
 */
export default function HearingTest() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [index, setIndex] = useState(() => firstIndex(TEST_FREQUENCIES));
  const [answers, setAnswers] = useState<ReadonlyMap<number, Answer>>(new Map());
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const [silent, setSilent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const playback = useRef<Playback | null>(null);

  const { offered, leftOut } = useMemo(() => offeredFrequencies(sampleRate), [sampleRate]);
  const current = Math.min(index, offered.length - 1);
  const frequency = offered[current] ?? offered[0] ?? 1000;
  const readout = useMemo(() => hearingReadout(offered, answers), [offered, answers]);

  const stop = useCallback(() => {
    playback.current?.stop();
  }, []);

  function goTo(next: number) {
    stop();
    setIndex(next);
    setPlayed(false);
    setMessage(null);
  }

  function play() {
    stop();
    setError(null);
    try {
      const facts = probeOutput();
      if (!facts) throw new ToolError(s.noAudio);
      const rate = facts.sampleRate;
      const { offered: playable } = offeredFrequencies(rate);
      setSampleRate(rate);
      // The list may have shrunk to what this output carries: play what is now selected.
      const position = Math.min(current, playable.length - 1);
      const tone = playable[position];
      if (tone === undefined) return;
      setIndex(position);
      const started = playSynth(
        toneSpec(tone, values.level, rate),
        () => {
          if (playback.current !== started) return;
          playback.current = null;
          setPlaying(false);
          setSilent(false);
          setMessage(s.played(hz(tone)));
        },
        setSilent,
      );
      playback.current = started;
      setPlaying(true);
      setPlayed(true);
      setSilent(false);
      setMessage(s.playing(hz(tone)));
    } catch (caught) {
      setError(caught);
    }
  }

  function answer(value: Answer) {
    stop();
    const next = new Map(answers);
    next.set(frequency, value);
    setAnswers(next);
    setIndex(nextIndex(offered, next, current));
    setPlayed(false);
    setMessage(s.recorded(hz(frequency), answerWords(value)));
  }

  function startOver() {
    stop();
    setAnswers(new Map());
    setIndex(firstIndex(offered));
    setPlayed(false);
    setMessage(null);
  }

  useEffect(() => {
    if (!playing) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') stop();
    }
    function onHide() {
      if (document.visibilityState === 'hidden') stop();
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [playing, stop]);

  useEffect(() => () => playback.current?.stop(), []);

  const status = message ?? s.ready(hz(frequency));

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Notice tone="warn">{s.volumeWarning}</Notice>
          <Pane title={s.test}>
            <div className="flex flex-col gap-4">
              <FieldsForm
                fields={fields}
                values={values}
                onChange={(key, value) => {
                  stop();
                  set(key, value);
                }}
                layout="stack"
              />
              <p className="text-xl font-semibold text-ink">
                {s.position(current + 1, offered.length, hz(frequency))}
              </p>
              {frequency >= HIGH_FROM ? <Notice tone="warn">{s.highWarning}</Notice> : null}
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" icon={<Play aria-hidden="true" />} onClick={play}>
                  {s.play}
                </Button>
                <Button icon={<Square aria-hidden="true" />} onClick={stop} disabled={!playing}>
                  {s.stop}
                </Button>
              </div>
              <p role="status" className="text-sm text-ink">
                {status}
              </p>
              {playing && silent ? (
                <Notice tone="warn" role="status">
                  {s.silent}
                </Notice>
              ) : null}
              {error ? <ErrorNotice error={error} /> : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  icon={<Check aria-hidden="true" />}
                  onClick={() => answer('heard')}
                  disabled={!played}
                >
                  {s.heardButton}
                </Button>
                <Button
                  icon={<X aria-hidden="true" />}
                  onClick={() => answer('notHeard')}
                  disabled={!played}
                >
                  {s.notHeardButton}
                </Button>
              </div>
              {!played ? <p className="text-sm text-ink-soft">{s.answerAfterPlaying}</p> : null}
              <p className="text-sm text-ink-soft">{s.escapeHint}</p>
              {sampleRate !== null && leftOut.length > 0 ? (
                <p className="text-sm text-ink-soft">
                  {s.leftOut(
                    formatNumber(sampleRate, 0),
                    hz(sampleRate / 2),
                    leftOut.map(hz).join(', '),
                  )}
                </p>
              ) : null}
            </div>
          </Pane>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.results}
            actions={
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcw aria-hidden="true" />}
                onClick={startOver}
                disabled={answers.size === 0}
              >
                {s.startOver}
              </Button>
            }
          >
            <ReadoutStatus summary={readout.summary} />
            <Readout data={{ ...readout, summary: undefined }} />
            <div className="mt-4 flex flex-wrap gap-1.5">
              {offered.map((tone, position) => (
                <Button
                  key={tone}
                  size="sm"
                  variant={position === current ? 'primary' : 'secondary'}
                  aria-current={position === current ? 'step' : undefined}
                  aria-label={s.testTone(hz(tone))}
                  onClick={() => goTo(position)}
                >
                  {formatNumber(tone, 0)}
                </Button>
              ))}
            </div>
          </Pane>
          <Notice tone="info" title={s.honestyTitle}>
            {s.honesty}
          </Notice>
        </div>
      </div>
    </ToolLayout>
  );
}
