/** What the browser reports about the audio output. */
export type OutputFacts = {
  /** Samples a second the output runs at: it carries only frequencies below half of this. */
  sampleRate: number;
  /** The most channels the output takes, as the browser is told (0 when it is not told). */
  maxChannelCount: number;
};

type AudioContextConstructor = new () => AudioContext;

/**
 * Reads the output's sample rate and channel count from a context opened and
 * closed at once. Call it inside the press that starts a sound, as
 * `playSynth` opens a context of its own. Null where the browser has no Web
 * Audio, so that the tool can say so in its own words.
 */
export function probeOutput(): OutputFacts | null {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Context) return null;
  let context: AudioContext;
  try {
    context = new Context();
  } catch {
    return null;
  }
  try {
    return {
      sampleRate: context.sampleRate,
      maxChannelCount: context.destination.maxChannelCount,
    };
  } catch {
    return null;
  } finally {
    void Promise.resolve(context.close()).catch(() => undefined);
  }
}
