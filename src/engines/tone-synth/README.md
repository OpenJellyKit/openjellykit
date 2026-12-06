# tone-synth

Makes sound from maths: steady tones, glides (sweeps), binaural pairs, keypad tones and noise. It
plays them through Web Audio and writes them as WAV. No samples, no FFmpeg.

```ts
import { playSynth, renderWav, type SynthSpec } from '@/engines/tone-synth';

const spec: SynthSpec = {
  sampleRate: 48_000,
  seconds: 10,
  channels: [
    {
      tones: [{ waveform: 'sine', frequency: 195, gain: 0.4 }],
      noise: { color: 'pink', gain: 0.1 },
    },
    {
      tones: [{ waveform: 'sine', frequency: 205, gain: 0.4 }],
      noise: { color: 'pink', gain: 0.1 },
    },
  ],
};

const playback = playSynth(spec, () => setPlaying(false)); // inside a click handler
playback.stop();
const blob = await renderWav(spec, '16', signal); // audio/wav, made in a worker
```

## The spec

`SynthSpec = { sampleRate, seconds, channels, ramp?, seed? }`. Each entry of `channels` is one
output channel: `{ tones, noise? }`, added together.

`ToneSpec = { waveform, frequency, endFrequency?, curve?, gain, start?, end? }`:

- `waveform`: `sine`, `square`, `sawtooth`, `triangle`. Every shape starts at zero and rises. Square
  and sawtooth are band-limited with a polynomial step (PolyBLEP) so that high notes do not alias
  badly; triangle and sine need nothing.
- `endFrequency` with `curve` makes a glide: `linear` (even in Hz) or `log` (even in octaves, the
  default). The phase is the exact integral of the frequency (`cyclesAt`), so a glide is continuous.
- `gain` is the peak amplitude, 0 to 1. Levels add: keep the sum at or below 1 to avoid clipping.
- `start` and `end` (seconds) gate the tone; a keypad sequence is a list of gated tone pairs.

`noise: { color: 'white' | 'pink' | 'brown', gain }`, always within -1 to 1, repeatable for a given
`seed`. Every tone and the noise get a raised-cosine fade of `ramp` seconds (default 5 ms) at each
end, so nothing clicks.

`checkSpec(spec)` throws a `ToolError` for a rate outside 8 to 192 kHz, a length outside 0 to
`MAX_SECONDS` (10 minutes), a frequency below 1 Hz or at or above half the sample rate, a level
outside 0 to 1, a tone window outside the sound, or more than `MAX_TONES` tones.

## Functions

- `createSynth(spec)`: `{ frames, position, next(count) }`, rendering the next piece as one
  `Float32Array` per channel. Phases are computed from each tone's own start, never accumulated, so
  the samples do not depend on how the sound is split.
- `synthesize(spec)`: the whole sound as `{ sampleRate, channels }` (`AudioData` of
  `@/engines/audio-buffer`).
- `synthToWav(spec, { bitDepth })`: straight into a WAV through `createWavWriter`, holding only the
  file. `renderWav(spec, bitDepth, signal)` does it in this engine's worker and returns a Blob.
- `playSynth(spec, onEnd?, onSilence?)` (browser): plays through an `AudioContext`, rendering a
  quarter second at a time 2.5 s ahead, at the device's own rate. Call it from a click handler.
  Returns `{ stop }`. With no audio output it calls `onSilence(true)` and ends by real time.
- `probeOutput()` (browser): what the browser reports about the audio output, `{ sampleRate,
maxChannelCount }`, from a context opened and closed at once; `null` with no Web Audio. Call it in
  the press that plays, to fit a sound to the rate (nothing at or above half of it).
- `cyclesAt`, `frequencyAt`, `waveSample`, `framesOf`: the maths, exported for tests and readouts.

## A clock for live audio

`AudioContext.currentTime` moves only while the device takes sound from the browser. On a machine
with no usable output (no device, some remote desktops and virtual machines, Firefox on a CI
runner) the context may never reach `running`, or its clock may never move, and a tool that takes
its beat, countdown or end from that clock would say it is playing while nothing moves.

`createAudioClock(readers, onChange?)` is the pure logic, over injected readers (`audio` seconds,
`running`, `monotonic` milliseconds), tested with fakes in `clock.test.ts`. `contextClock(context,
onChange?)` binds it to a live context and `performance.now()`.

- `now()` is the time on the tool's timeline, in seconds. It follows the audio clock while that
  runs and real time while it is stalled, never goes back and never jumps when it changes over.
  Each call is also the check, so call it at least every few hundred milliseconds while playing.
- `toAudio(time)` converts a timeline time to the audio clock, for `start()`, `stop()` and ramps.
  Until a stall it is the identity, so a working device is scheduled exactly as before.
- `stalled` is true while nothing can be heard. `onChange(true)` reports a stall, `onChange(false)`
  the audio clock starting later; after that the offset between the two clocks has changed, so
  anything booked on the audio clock for a fixed timeline time must be booked again.

A stall is a window of at least `STALL_MS` (400 ms) of real time at whose end the context is not
`running`, or in which the audio clock did not move at all (the first window, which leaves a slow
device time to open) or moved less than `MIN_AUDIO_RATE` (half) of the real time that passed.

Used by the metronome (the beat), the noise generator (its timer), `playSynth` and the Morse
player (their end). A tool shows a stall in its own words; end-to-end tests force one with
`stallAudioClock(page)` from `e2e/support.ts`.
