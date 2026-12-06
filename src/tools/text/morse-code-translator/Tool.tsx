'use client';

import { Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { contextClock } from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import { TextTransformShell } from '@/shells';
import { Button, Card, ErrorNotice } from '@/ui';
import { measureMorse, morseTimeline, playableMorse, translate, unitSeconds } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * The shell owns the input, so the Morse to play is captured from each
 * transform call. Calls run in order and the last one describes what is on
 * screen; runOnEmpty makes clearing the input clear it here too.
 */

type Playable = { morse: string; wpm: number; frequency: number };

const PEAK = 0.4;
const RAMP_SECONDS = 0.005;
const LEAD_IN_SECONDS = 0.05;
/** How often playback checks that the audio clock is moving. */
const WATCH_MS = 100;

type AudioContextConstructor = new () => AudioContext;

function audioContextClass(): AudioContextConstructor | null {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  return typeof scope.AudioContext === 'function'
    ? scope.AudioContext
    : (scope.webkitAudioContext ?? null);
}

export default function MorseCodeTranslator() {
  const [playable, setPlayable] = useState<Playable>({ morse: '', wpm: 20, frequency: 600 });
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<ToolError | null>(null);
  const context = useRef<AudioContext | null>(null);
  const watch = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const timing = useMemo(() => measureMorse(playable.morse), [playable.morse]);
  const seconds = timing.units * unitSeconds(playable.wpm);

  function stop(message: string) {
    clearInterval(watch.current);
    const current = context.current;
    context.current = null;
    if (current) void current.close().catch(() => undefined);
    setPlaying(false);
    setStatus(message);
  }

  useEffect(() => {
    const live = context;
    const watching = watch;
    return () => {
      clearInterval(watching.current);
      void live.current?.close().catch(() => undefined);
      live.current = null;
    };
  }, []);

  function run(input: string, options: Options) {
    const morse = options.direction === 'encode' ? null : playableMorse(input, options);
    try {
      const result = translate(input, options);
      setPlayable({
        morse: morse ?? result.output,
        wpm: options.wpm,
        frequency: options.frequency,
      });
      return result;
    } catch (thrown) {
      setPlayable({ morse: '', wpm: options.wpm, frequency: options.frequency });
      throw thrown;
    }
  }

  function play() {
    setError(null);
    const Context = audioContextClass();
    if (!Context) {
      setError(new ToolError(s.noAudio));
      return;
    }
    let timeline;
    try {
      timeline = morseTimeline(playable.morse, playable.wpm);
    } catch (thrown) {
      if (thrown instanceof ToolError) setError(thrown);
      else throw thrown;
      return;
    }
    if (timeline.tones.length === 0) return;
    let created: AudioContext | null = null;
    try {
      // Created inside the click, before any await, so Safari lets it make sound.
      const audio = new Context();
      created = audio;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = playable.frequency;
      gain.gain.setValueAtTime(0, audio.currentTime);
      const begin = audio.currentTime + LEAD_IN_SECONDS;
      for (const tone of timeline.tones) {
        const ramp = Math.min(RAMP_SECONDS, tone.duration / 4);
        const start = begin + tone.start;
        const end = start + tone.duration;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(PEAK, start + ramp);
        gain.gain.setValueAtTime(PEAK, end - ramp);
        gain.gain.linearRampToValueAtTime(0, end);
      }
      oscillator.connect(gain).connect(audio.destination);
      oscillator.onended = () => {
        if (context.current === audio) stop(s.finished);
      };
      oscillator.start(begin);
      oscillator.stop(begin + timeline.total + RAMP_SECONDS);
      context.current?.close().catch(() => undefined);
      context.current = audio;
      void audio.resume().catch(() => undefined);
      // With no audio output the clock never moves and the tone never ends: say so, and end by real time.
      const clock = contextClock(audio, (stalled) => {
        if (context.current === audio) setStatus(stalled ? s.silent : s.playing);
      });
      const endsAt = clock.now() + LEAD_IN_SECONDS + timeline.total + RAMP_SECONDS;
      clearInterval(watch.current);
      watch.current = setInterval(() => {
        if (clock.now() >= endsAt && clock.stalled && context.current === audio) {
          stop(s.silentEnded);
        }
      }, WATCH_MS);
      setPlaying(true);
      setStatus(s.playing);
    } catch {
      if (created && context.current !== created) {
        void created.close().catch(() => undefined);
      }
      stop('');
      setError(new ToolError(s.audioFailed));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <TextTransformShell
        fields={fields}
        sample={s.sample}
        runOnEmpty
        input={{ label: s.inputLabel, placeholder: s.placeholder }}
        output={{
          label: s.outputLabel,
          filename: (o) => (o.direction === 'encode' ? 'morse.txt' : 'decoded.txt'),
        }}
        swap={(o) => ({ direction: o.direction === 'encode' ? 'decode' : 'encode' })}
        transform={(input, options) => run(input, options)}
      />
      <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <span className="text-sm font-medium text-ink">{s.listen}</span>
        {playing ? (
          <Button icon={<Square aria-hidden="true" />} onClick={() => stop(s.stopped)}>
            {s.stop}
          </Button>
        ) : (
          <Button icon={<Play aria-hidden="true" />} disabled={timing.symbols === 0} onClick={play}>
            {s.play}
          </Button>
        )}
        <p className="text-sm text-ink-soft">
          {timing.symbols === 0 ? s.nothingToPlay : s.length(seconds, playable.wpm)}
        </p>
        <p role="status" className="text-sm text-ink-soft">
          {status}
        </p>
      </Card>
      {error ? <ErrorNotice error={error} /> : null}
    </div>
  );
}
