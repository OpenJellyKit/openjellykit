import { ToolError } from '@/lib/errors';
import { contextClock } from './clock';
import { s } from './strings';
import { createSynth, type SynthSpec } from './synth';

/** Seconds of sound rendered per piece, and kept queued ahead of the speaker. */
const PIECE_SECONDS = 0.25;
// Background tabs may run timers only once a second, so keep more than that queued.
const AHEAD_SECONDS = 2.5;
const PUMP_MS = 100;

export type Playback = {
  /** Stops at once. Safe to call more than once. */
  stop: () => void;
};

type AudioContextConstructor = new () => AudioContext;

function audioContextConstructor(): AudioContextConstructor | undefined {
  const scope = globalThis as typeof globalThis & {
    webkitAudioContext?: AudioContextConstructor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

/**
 * Plays a spec through the speakers, rendering it a quarter of a second at a
 * time just ahead of where it is heard, so that even a ten-minute sound
 * starts at once and holds little memory. It plays at the device's own sample
 * rate, which keeps the pitch exact. Call it from a click or key handler:
 * Safari only lets a page start sound in response to one. `onEnd` runs once,
 * when the sound finishes or is stopped.
 *
 * On a device that gives the browser no audio output the audio clock never
 * moves, so no piece would ever end. `onSilence(true)` then says nothing can
 * be heard, and the playback ends when the sound would have, by real time.
 * `onSilence(false)` says the audio clock has started after all.
 */
export function playSynth(
  spec: SynthSpec,
  onEnd?: () => void,
  onSilence?: (silent: boolean) => void,
): Playback {
  const Context = audioContextConstructor();
  if (!Context) throw new ToolError(s.noPlayback);
  let context: AudioContext;
  try {
    context = new Context();
  } catch (cause) {
    throw new ToolError(s.noPlayback, { cause });
  }
  let synth;
  try {
    synth = createSynth({ ...spec, sampleRate: context.sampleRate });
  } catch (error) {
    void Promise.resolve(context.close()).catch(() => undefined);
    throw error;
  }
  // A context closed before it starts (a stop at once, or Firefox with no sound device, where it
  // never starts) rejects its resume. Nothing is lost then: the stall clock below covers it.
  void Promise.resolve(context.resume()).catch(() => undefined);

  const sources = new Set<AudioBufferSourceNode>();
  const clock = contextClock(context, (stalled) => onSilence?.(stalled));
  let next = context.currentTime + 0.05;
  const endsAt = clock.now() + 0.05 + synth.frames / context.sampleRate;
  let finished = false;
  const piece = Math.max(1, Math.round(PIECE_SECONDS * context.sampleRate));

  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    for (const source of sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // A source that never started cannot be stopped; it is dropped anyway.
      }
      try {
        source.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    sources.clear();
    void Promise.resolve(context.close()).catch(() => undefined);
    onEnd?.();
  };

  const pump = () => {
    if (finished) return;
    const now = clock.now();
    if (clock.stalled) {
      if (now >= endsAt) finish();
      return;
    }
    while (synth.position < synth.frames && next < context.currentTime + AHEAD_SECONDS) {
      const channels = synth.next(piece);
      const frames = channels[0]?.length ?? 0;
      const buffer = context.createBuffer(channels.length, frames, context.sampleRate);
      channels.forEach((data, index) => buffer.getChannelData(index).set(data));
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        sources.delete(source);
        if (synth.position >= synth.frames && sources.size === 0) finish();
      };
      source.start(next);
      sources.add(source);
      next += frames / context.sampleRate;
    }
  };

  const timer = setInterval(pump, PUMP_MS);
  pump();
  return { stop: finish };
}
