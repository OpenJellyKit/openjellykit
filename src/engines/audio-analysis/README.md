# audio-analysis

Measures decoded audio (`Float32Array` channels, as `@/engines/audio-buffer` decodes them): waveform
summaries for drawing, spectra, the strongest frequency and the note it is nearest. Pure and
synchronous; for a long file call it from a worker.

```ts
import {
  averageSpectrum,
  dominantFrequency,
  noteOf,
  spectrogram,
  detectPitch,
  waveformPeaks,
} from '@/engines/audio-analysis';

const peaks = waveformPeaks(audio.channels, 1200); // { min, max, rms } per bucket, channels averaged
const grid = spectrogram(mono, audio.sampleRate, {
  windowSize: 2048,
  columns: 1200,
  window: 'hann',
});
const { db, binHz } = averageSpectrum(mono, audio.sampleRate, { windowSize: 8192 });
const strongest = dominantFrequency(db, binHz); // { frequency, levelDb } | null
const note = strongest && noteOf(strongest.frequency); // { name: 'A', octave: 4, cents: -3, midi: 69 }
const pitch = detectPitch(frame, rate); // { frequency: 110.02, confidence: 0.97 } | null
```

## Functions

- `waveformPeaks(channels, buckets, source = 'mix')`: the lowest, highest and RMS sample of each of
  `buckets` equal stretches (at most `MAX_BUCKETS`). `source` is `'mix'` (channels averaged) or a
  channel index; a channel that does not exist gives zeros.
- `reducePeaks(peaks, buckets)`: the same summary at a coarser size, from finer peaks, so a drawing
  can change width without reading the audio again.
- `fft(re, im)`: in-place radix-2 forward transform, unnormalised. Power-of-two lengths only.
- `windowCoefficients(kind, size)`: `hann`, `hamming` or `blackman`.
- `spectrogram(samples, rate, { windowSize, columns, window })`: one windowed frame centred on each
  of `columns` evenly spaced moments (at most `MAX_COLUMNS`), so the cost follows the picture's
  width, not the audio's length. Levels are dB where a full-scale sine centred on a bin reads 0;
  empty bins read `FLOOR_DB` (-200). `data[c * bins + b]`, `bins = windowSize / 2 + 1`.
- `averageSpectrum(samples, rate, { windowSize, window, maxFrames = 2048 })`: Welch's average of
  half-overlapping frames, at most `maxFrames` of them spread evenly.
- `dominantFrequency(db, binHz, { minHz = 20, silenceDb = -100 })`: the loudest bin at or above
  `minHz`, refined by a parabola through its neighbours; null in silence.
- `detectPitch(frame, rate, { minHz = 30, maxHz = 2000, threshold = 0.15, silenceDb = -60,
minConfidence = 0.6 })`: the fundamental of one frame of sound (a microphone's latest samples, a
  slice of a file) by the YIN method, `{ frequency, confidence }` with confidence from 0 to 1, or
  null for silence (RMS under `silenceDb`), noise, or a period outside the range. It takes the
  first period that repeats closely enough, so a plucked string whose second harmonic is louder
  than its fundamental still reads at the fundamental, not an octave up; and a sound above
  `maxHz` is refused rather than read at a subharmonic. Lag products come from an FFT: about a
  millisecond for 8192 samples, cheap enough to call every animation frame. Frames up to
  `MAX_WINDOW` samples; any length, not only powers of two.
  - **Range:** with the defaults, 30 Hz to 2 kHz, tested at 44.1 and 48 kHz on frames of 4096
    samples (`pitchFrameSize` at those rates) and 8192. A pitch is reported up to a quarter of a
    semitone beyond either end, so a note at an end is not lost to a few cents' error; further
    out it is null, never the nearest end.
  - **Accuracy** (the bounds `pitch.test.ts` holds it to, over the whole range, both ends
    included): a pure tone within 0.25 cents; a tone with harmonics within 1.5 cents, including
    a low note whose second harmonic is stronger than its fundamental (E1 41.20 Hz and E2
    82.41 Hz: it reads the fundamental, not the octave above); in white noise at 20 dB
    signal-to-noise, a tone with harmonics within 8 cents and a pure tone within 10 (worst
    measured over every half semitone of the range, six noise seeds: 6.1 and 8.6 cents).
    Plucked-string signals (decaying partials, inharmonicity coefficient 0.00008) from 41 Hz
    to 1.3 kHz read within 5 cents; stiffer strings pull the reading sharp, most just after
    the attack.
  - **Noisier than 20 dB:** still the fundamental, never an octave off, but less exact: within
    30 cents at 10 dB and 60 cents at 3 dB (or null there); null at 0 dB.
  - **Confidence** is one minus YIN's normalised difference at the period found: 1 for a
    perfectly repeating frame, falling as noise or a changing pitch makes it repeat less. It
    falls steadily with noise (on average about 0.9 at 10 dB and 0.7 at 3 dB), so a caller can
    set its own floor above `minConfidence`; under that floor the result is null.
  - **Two notes at once** (two strings a fifth apart) read as their common fundamental, an
    octave below the lower note: the sum repeats at that period. Feed it one note at a time.
  - **No pitch:** null for silence, white noise alone, a pitch outside the range, and a frame
    too short to hold two periods of the sound.
- `pitchFrameSize(rate, minHz = 30)`: the power-of-two frame length that holds two periods of
  `minHz`, the least `detectPitch` needs to find it (4096 at 48 kHz). Twice that steadies low notes.
- `noteOf(frequency, a4 = 440)`: nearest equal-tempered note (sharps), octave in scientific pitch
  notation (middle C is C4), cents from it, MIDI number.

Window sizes are powers of two from `MIN_WINDOW` (64) to `MAX_WINDOW` (32,768); anything else is a
`RangeError`, because a tool offers only valid sizes.
