'use client';

import { ArrowLeftRight, AudioLines, Square, Volume1, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playSynth, probeOutput, type OutputFacts, type Playback } from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { Button, ErrorNotice, FieldsForm, Notice, Pane, ToolLayout, useFieldValues } from '@/ui';
import {
  outputLayout,
  speakerAt,
  speakerPlan,
  sweepFrequencyAt,
  sweepTop,
  type Pattern,
  type Speaker,
  type SpeakerPlan,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** How often the page checks which speaker is sounding. */
const TICK_MS = 100;

type Running = { plan: SpeakerPlan; startedAt: number };

function channelWords(output: OutputFacts | null): string {
  if (!output) return s.channelsUnknown;
  const count = output.maxChannelCount;
  const layout = outputLayout(count);
  if (layout === 'mono') return s.channelsMono;
  if (layout === 'surround') return s.channelsSurround(count);
  if (layout === 'unreported') return s.channelsUnreported;
  return s.channelsReported(count);
}

function speakerWords(speaker: Speaker, plan: SpeakerPlan): string {
  if (plan.sweep) return s.playingSweep(formatNumber(plan.sweep.to, 0));
  if (speaker === 'left') return s.playingLeft;
  if (speaker === 'right') return s.playingRight;
  return s.playingBoth;
}

/*
 * A custom layout: no shell plays sound. The tests are made by the tone-synth
 * engine, one spec channel per speaker. The page follows the same timeline
 * by the clock to name the speaker sounding, and says it to screen readers
 * once per change.
 */
export default function SpeakerTest() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const [running, setRunning] = useState<Running | null>(null);
  const [speaker, setSpeaker] = useState<Speaker | null>(null);
  const [sweepHz, setSweepHz] = useState<number | null>(null);
  const [silent, setSilent] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [output, setOutput] = useState<OutputFacts | null>(null);
  const [error, setError] = useState<unknown>(null);
  const playback = useRef<Playback | null>(null);

  const stop = useCallback(() => {
    playback.current?.stop();
  }, []);

  function play(pattern: Pattern) {
    playback.current?.stop();
    setError(null);
    try {
      const facts = probeOutput();
      if (!facts) throw new ToolError(s.noAudio);
      setOutput(facts);
      const plan = speakerPlan(pattern, values.level, facts.sampleRate);
      const current = playSynth(
        plan.spec,
        () => {
          if (playback.current !== current) return;
          playback.current = null;
          setRunning(null);
          setSpeaker(null);
          setSweepHz(null);
          setSilent(false);
          setStopped(true);
        },
        setSilent,
      );
      playback.current = current;
      setSilent(false);
      setStopped(false);
      setRunning({ plan, startedAt: performance.now() });
      setSpeaker(speakerAt(plan.segments, 0));
      setSweepHz(sweepFrequencyAt(plan, 0));
    } catch (caught) {
      setError(caught);
    }
  }

  // Follow the timeline: the speaker label changes only when the speaker does.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const t = (performance.now() - running.startedAt) / 1000;
      const now = speakerAt(running.plan.segments, t);
      if (now) setSpeaker(now);
      setSweepHz(sweepFrequencyAt(running.plan, t));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

  // Escape stops; so does hiding or leaving the page.
  const playing = running !== null;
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

  const status =
    running && speaker ? speakerWords(speaker, running.plan) : stopped ? s.stopped : s.idle;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Notice tone="warn">{s.volumeWarning}</Notice>
          <Pane title={s.tests}>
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
              <div className="grid grid-cols-3 gap-2">
                <Button icon={<Volume1 aria-hidden="true" />} onClick={() => play('left')}>
                  {s.left}
                </Button>
                <Button icon={<Volume2 aria-hidden="true" />} onClick={() => play('both')}>
                  {s.both}
                </Button>
                <Button
                  icon={<Volume1 aria-hidden="true" className="-scale-x-100" />}
                  onClick={() => play('right')}
                >
                  {s.right}
                </Button>
              </div>
              <Button
                icon={<ArrowLeftRight aria-hidden="true" />}
                onClick={() => play('alternate')}
              >
                {s.alternate}
              </Button>
              <p className="text-sm text-ink-soft">{s.sweepWarning}</p>
              <Button icon={<AudioLines aria-hidden="true" />} onClick={() => play('sweep')}>
                {s.sweep}
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  icon={<Square aria-hidden="true" />}
                  onClick={stop}
                  disabled={!playing}
                >
                  {s.stop}
                </Button>
                <span className="text-sm text-ink-soft">{s.escapeHint}</span>
              </div>
            </div>
          </Pane>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.nowPlaying}>
            <div className="flex flex-col gap-3">
              <p role="status" className="text-2xl font-semibold text-ink">
                {status}
              </p>
              {running?.plan.sweep && sweepHz !== null ? (
                <p className="font-mono text-lg text-ink-soft tabular-nums" aria-hidden="true">
                  {s.sweepNow(formatNumber(sweepHz, 0))}
                </p>
              ) : null}
              {running && silent ? (
                <Notice tone="warn" role="status">
                  {s.silent}
                </Notice>
              ) : null}
              {error ? <ErrorNotice error={error} /> : null}
              <p className="text-sm text-ink-soft">{channelWords(output)}</p>
              {output && sweepTop(output.sampleRate) < 20_000 ? (
                <p className="text-sm text-ink-soft">
                  {s.sweepRateNote(
                    formatNumber(output.sampleRate, 0),
                    formatNumber(sweepTop(output.sampleRate), 0),
                  )}
                </p>
              ) : null}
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
