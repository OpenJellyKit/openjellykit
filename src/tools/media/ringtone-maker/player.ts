import type { AudioData } from '@/engines/audio-buffer';
import { contextClock, type AudioClock } from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/*
 * The preview: the selected part of the track through Web Audio, with the
 * volume the saved ringtone will have. Only the selection is copied into the
 * browser's buffer, so previewing a long track costs no more than its clip.
 */

export type PreviewRequest = {
  /** The part to play, in seconds of the track. */
  start: number;
  end: number;
  /** The gain normalizing gives the clip, as a factor; 1 for none. */
  gain: number;
  /** The fades as evenly spaced volume points over the clip, or null for none. */
  envelope: Float32Array | null;
  /** Read at the end of every pass, so the switch can be changed while it plays. */
  loop: () => boolean;
  /** Called once, when the preview ends by itself or is stopped. */
  onEnd: () => void;
  /** Called with true when the device gives the browser no sound output, false when it does again. */
  onSilence: (silent: boolean) => void;
};

export type Preview = {
  /** Where the preview is, in seconds of the track. */
  position: () => number;
  /** Stops at once. Safe to call more than once. */
  stop: () => void;
};

type ContextClass = new () => AudioContext;

function contextClass(): ContextClass | undefined {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: ContextClass };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

/** How often the clock is read while playing: each reading is also the check for a stall. */
const WATCH_MS = 100;

/**
 * Plays the selection. Call it from a click or key handler: Safari only lets
 * a page start sound in answer to one. Throws a ToolError where the browser
 * has no Web Audio or cannot hold the clip.
 */
export function playSelection(audio: AudioData, request: PreviewRequest): Preview {
  const Context = contextClass();
  if (!Context) throw new ToolError(s.noPlayback);
  const { sampleRate } = audio;
  const from = Math.max(0, Math.round(request.start * sampleRate));
  const to = Math.min(audio.channels[0]?.length ?? 0, Math.round(request.end * sampleRate));
  const frames = to - from;
  if (frames <= 0) throw new ToolError(s.emptySelection);

  let context: AudioContext;
  try {
    context = new Context();
  } catch (cause) {
    throw new ToolError(s.noPlayback, { cause });
  }
  let buffer: AudioBuffer;
  try {
    buffer = context.createBuffer(audio.channels.length, frames, sampleRate);
    audio.channels.forEach((channel, index) =>
      buffer.getChannelData(index).set(channel.subarray(from, to)),
    );
  } catch (cause) {
    void Promise.resolve(context.close()).catch(() => undefined);
    throw new ToolError(s.cannotPreview, { detail: s.cannotPreviewDetail, cause });
  }
  // A context closed before it starts (stopped at once, or no sound device) rejects its resume.
  void Promise.resolve(context.resume()).catch(() => undefined);

  const seconds = frames / sampleRate;
  const curve = volumeCurve(request.gain, request.envelope);
  const clock: AudioClock = contextClock(context, request.onSilence);
  let source: AudioBufferSourceNode | null = null;
  let passStart = clock.now();
  let finished = false;

  const drop = () => {
    if (!source) return;
    source.onended = null;
    try {
      source.stop();
    } catch {
      // A source that never started cannot be stopped; it is dropped anyway.
    }
    source.disconnect();
    source = null;
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(watch);
    drop();
    void Promise.resolve(context.close()).catch(() => undefined);
    request.onEnd();
  };

  const pass = () => {
    drop();
    const next = context.createBufferSource();
    next.buffer = buffer;
    const volume = context.createGain();
    const at = context.currentTime + 0.03;
    if (curve) {
      volume.gain.setValueAtTime(curve[0] ?? 1, context.currentTime);
      volume.gain.setValueCurveAtTime(curve, at, seconds);
    } else {
      volume.gain.value = request.gain;
    }
    next.connect(volume);
    volume.connect(context.destination);
    next.onended = () => {
      if (source === next) turn();
    };
    next.start(at);
    source = next;
    passStart = clock.now() + 0.03;
  };

  /** The end of a pass: once more round, or done. */
  const turn = () => {
    if (finished) return;
    if (request.loop()) pass();
    else finish();
  };

  // With no sound output nothing ever ends by itself: real time ends the pass then.
  const watch = setInterval(() => {
    if (!finished && clock.now() >= passStart + seconds && clock.stalled) turn();
  }, WATCH_MS);

  pass();
  return {
    position: () => request.start + Math.min(seconds, Math.max(0, clock.now() - passStart)),
    stop: finish,
  };
}

/** The gain over the clip as the browser wants it: the fades, scaled by the normalizing gain. */
function volumeCurve(gain: number, envelope: Float32Array | null): Float32Array | null {
  if (!envelope || envelope.length < 2) return null;
  return gain === 1 ? envelope : envelope.map((value) => value * gain);
}
