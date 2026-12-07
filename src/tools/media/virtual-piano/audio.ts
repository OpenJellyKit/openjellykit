/**
 * The piano's sound, in Web Audio: one sine oscillator per partial, each
 * with its own decay, through a release gain per note, a master volume and
 * a limiter. Browser only.
 */
import { voiceFor, type Timbre } from './logic';

type AudioContextClass = new () => AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

export function canPlay(): boolean {
  return audioContextClass() !== undefined;
}

type Sounding = { oscillators: OscillatorNode[]; gate: GainNode; release: number };

export type PianoAudio = {
  start(midi: number, timbre: Timbre): void;
  stop(midi: number): void;
  setVolume(fraction: number): void;
  /** Browsers start a page's audio paused until a gesture; call this from one. */
  wake(): void;
  close(): void;
};

/** Null when the browser has no Web Audio. Create it inside a pointer or key handler. */
export function createPianoAudio(volume: number): PianoAudio | null {
  const Context = audioContextClass();
  if (!Context) return null;
  let context: AudioContext;
  try {
    context = new Context();
  } catch {
    return null;
  }
  let master: GainNode;
  try {
    master = context.createGain();
    master.gain.value = volume;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    master.connect(limiter);
    limiter.connect(context.destination);
  } catch {
    void Promise.resolve(context.close()).catch(() => undefined);
    return null;
  }
  const sounding = new Map<number, Sounding>();

  function stop(midi: number) {
    const note = sounding.get(midi);
    if (!note) return;
    sounding.delete(midi);
    const now = context.currentTime;
    // The gate was never automated before, so its value is exactly 1 here in every browser.
    note.gate.gain.setValueAtTime(1, now);
    note.gate.gain.setTargetAtTime(0, now, note.release / 4);
    for (const oscillator of note.oscillators) {
      try {
        oscillator.stop(now + note.release * 2);
      } catch {
        // Already stopped or context closed.
      }
    }
    note.oscillators[0]?.addEventListener('ended', () => note.gate.disconnect(), { once: true });
  }

  function start(midi: number, timbre: Timbre) {
    if (context.state === 'closed') return;
    stop(midi);
    const voice = voiceFor(timbre, midi, context.sampleRate);
    const now = context.currentTime;
    const gate = context.createGain();
    gate.connect(master);
    const oscillators = voice.partials.map((partial) => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = partial.frequency;
      const level = context.createGain();
      level.gain.setValueAtTime(0, now);
      level.gain.linearRampToValueAtTime(partial.gain, now + voice.attack);
      if (partial.decay !== null) {
        level.gain.setTargetAtTime(0, now + voice.attack, partial.decay);
      }
      oscillator.connect(level);
      level.connect(gate);
      oscillator.start(now);
      return oscillator;
    });
    sounding.set(midi, { oscillators, gate, release: voice.release });
  }

  return {
    start,
    stop,
    setVolume(fraction) {
      if (context.state === 'closed') return;
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(fraction, now, 0.02);
    },
    wake() {
      if (context.state !== 'running' && context.state !== 'closed') {
        void Promise.resolve(context.resume()).catch(() => undefined);
      }
    },
    close() {
      for (const midi of [...sounding.keys()]) stop(midi);
      void Promise.resolve(context.close()).catch(() => undefined);
    },
  };
}
