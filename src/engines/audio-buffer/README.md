# audio-buffer

Decode audio in the browser, process it as Float32 channels, write WAV. No FFmpeg.

```ts
import { processAudioFile } from '@/engines/audio-buffer';

const { blob, report } = await processAudioFile(
  file,
  [
    { op: 'normalize', peakDb: -1 },
    { op: 'fade', fadeIn: 0, fadeOut: 2, curve: 'equal-power' },
  ],
  { bitDepth: '16' },
  { signal, onStage: (stage) => progress(null, stage === 'decoding' ? s.decoding : s.working) },
);
```

## Data

`AudioData = { sampleRate, channels: Float32Array[] }`: one array per channel, all the same length,
nominally -1 to 1. Every processing function returns new arrays and leaves its input alone.

## Decoding (browser only)

- `decodeAudio(blob, { sampleRate?, expectedSeconds?, signal? })`: uncompressed WAV (8 to 32-bit
  integer, 32 or 64-bit float, plain or extensible) is read directly and exactly. Anything else,
  including the soundtrack of a video, goes through `decodeAudioData` on an `OfflineAudioContext`
  (or Safari's `webkitOfflineAudioContext`, callback form handled). Without `sampleRate` the file's
  own rate is read from its headers where possible (`sniffSampleRate`: MP3, ADTS and MP4 AAC at
  32 kHz and above, ALAC, FLAC, Ogg Vorbis, Opus), else `FALLBACK_RATE` (48 kHz). Throws
  `ToolError` when the browser has no decoder, cannot read the file, finds no audio, or the audio
  is over the budget.
- `probeDuration(file)`: the length the browser reports from metadata, or undefined.

## Processing (pure, synchronous, tested in Node)

`applyGain(audio, db)`, `fade(audio, { fadeIn, fadeOut, curve: 'linear' | 'equal-power' |
's-curve' })`, `normalize(audio, peakDb) -> { audio, gainDb }`, `reverse`, `toMono` (average),
`toStereo`, `swapChannels`, `extractChannel(audio, index)`, `remixChannels(audio, mode)`,
`trim(audio, startSeconds, endSeconds | null)`, `concat(clips)`, `changeSpeed(audio, factor)`
(tape-style, 0.25 to 4), `resample(audio, rate)` (windowed sinc, band-limited when lowering),
`peak`, `rms`, `countClipped`, `dbToGain`, `gainToDb`.

`timeStretch(audio, tempo)` (0.25 to 4) changes the duration and keeps the pitch, by WSOLA: Hann
frames every 20 ms, each read from where the tempo puts it, shifted by up to 10 ms to where the
waveform best continues the previous frame (coarse search on a decimated mono guide, then refined at
full rate). Every channel is cut at the same places. `pitchShift(audio, semitones)` (±24, fractions
allowed) stretches by the pitch ratio and resamples back, so the length is exactly kept.
`semitonesToRatio`.

`removeSilence(audio, { thresholdDb, minSilence, keep, scope })` measures RMS over 10 ms windows (a
window is silent when every channel is at or below the threshold), always removes the silence at
the start and end, and with scope `'all'` shortens each pause of at least `minSilence` seconds to
`keep` seconds, with a 3 ms fade on both sides of every join. Returns `{ audio, removedSeconds,
cuts }`; throws when everything or nothing is silent. `findSilence` and `silenceCuts` are the two
halves, for a tool that wants to show what would go.

`joinClips(clips, transition, sampleRate?)` joins in order, resampling to `sampleRate` or the
highest rate among the clips; `transition` is `{ kind: 'none' }`, `{ kind: 'gap', seconds }` or
`{ kind: 'crossfade', seconds }` (equal-power, at most half of either clip, up to
`MAX_TRANSITION_SECONDS`).

`applyOps(audio, ops)` runs a list of `AudioOp` steps (plain data: `gain`, `fade`, `normalize`,
`reverse`, `channels`, `trim`, `speed`, `tempo`, `pitch`, `silence`). `render(audio, ops, { bitDepth, sampleRate? })` does that,
resamples if asked and encodes, returning `{ wav, report }`. The report holds facts, not
sentences: rate, channel count, seconds, input and output peak, samples beyond full scale, and the
gain a normalize step applied, and what a silence step removed.
`renderJoin(clips, transition, output)` is the same for a join.

## WAV

`encodeWav(channels, sampleRate, { bitDepth: '16' | '24' | '32f' })`: 44-byte header, format 1
(integer, clamped and rounded, no dither) or 3 (float, values kept as they are). `decodeWav(bytes)`
returns null for anything it does not read, so the caller can fall back to the browser.
`createWavWriter(channelCount, frames, sampleRate, { bitDepth })` allocates a WAV of known length
and takes samples piece by piece with `write(channels)`, for sounds made in chunks (encodeWav uses
it).

## Times

`parseTimecode(text)` reads "90", "1:30", "1:02:03.25" (a decimal comma too) as seconds, null for
blank, and throws a `ToolError` that names the text otherwise. `formatTimecode(seconds)` writes
"1:23.5" or "1:02:03".

## Off the main thread

`renderInWorker(audio, ops, output, signal)` runs `render` in this engine's worker, handing the
channels over (they are unusable afterwards). Aborting the signal terminates the worker.
`processAudioFile(file, ops, output, { signal, onStage })` is decode plus `renderInWorker`, returning
`{ blob, report }`. `joinInWorker(clips, transition, output, signal)` and
`joinAudioFiles(files, transition, output, { signal, onStage, onFile })` do the same for a join; the
files are decoded one at a time and the set is refused once their decoded audio together passes the
budget.

## Limits

`MAX_DECODED_BYTES` (512 MiB of samples, about `BUDGET_MINUTES` = 23 minutes of 48 kHz stereo).
Processing holds input, result and WAV at once, so the peak is about three times that.
`checkBudget(samples)` and `checkDuration(seconds, rate, channels)` throw the engine's message.
