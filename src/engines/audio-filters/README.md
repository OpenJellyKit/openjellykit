# audio-filters

Biquad (second-order IIR) filters for decoded audio, as plain `Float32Array` channels. No Web
Audio: the same arithmetic runs in a unit test, in a worker and in every browser, so a result does
not depend on which browser made it.

```ts
import { filterChannels, type FilterBand } from '@/engines/audio-filters';

const bands: FilterBand[] = [
  { kind: 'highpass', frequency: 80 },
  { kind: 'peaking', frequency: 3000, gainDb: 3, q: 1 },
  { kind: 'highshelf', frequency: 10_000, gainDb: -2 },
];
const channels = filterChannels(audio.channels, bands, audio.sampleRate);
```

## Bands

`FilterBand = { kind, frequency, gainDb?, q? }` with `kind` one of `peaking`, `lowshelf`,
`highshelf`, `highpass`, `lowpass`. `gainDb` (±`MAX_GAIN_DB` = 24) applies to peaks and shelves;
`q` (`MIN_Q` 0.1 to `MAX_Q` 24, default 1/√2) is the width of a peak, the steepness of a shelf and
the resonance of a pass. Frequencies run from `MIN_FREQUENCY` (10 Hz) to `MAX_FREQUENCY` (40 kHz).
`checkBand(band)` throws the engine's `ToolError` for anything outside those ranges.

For a 24 dB per octave pass, use two bands of the same kind and frequency with the Q values in
`BUTTERWORTH_4_Q`.

## Functions

- `designBiquad(band, sampleRate)`: normalised coefficients `{ b0, b1, b2, a1, a2 }` (cookbook
  formulas), or `null` for a band that changes nothing: a peak or shelf of 0 dB, or a peak, high
  shelf or low pass at or above the Nyquist limit (taken as 0.49 of the rate). A high pass or low
  shelf above that limit is pulled just below it.
- `designBands(bands, sampleRate)`: the non-null filters of a list.
- `filterChannel(channel, filters)`: runs the filters in series (transposed direct form II, double
  precision state). A NaN or infinite sample counts as silence. Returns a new array.
- `filterChannels(channels, bands, sampleRate)`: every channel through the same bands.
- `magnitudeDb(filters, frequency, sampleRate)`: the combined response at a frequency, for drawing
  a curve or checking a design.

Filtering is causal and starts from silence, like an analogue filter: a high pass removes a DC
offset gradually rather than at once, and peaks and passes shift phase near their frequency.
