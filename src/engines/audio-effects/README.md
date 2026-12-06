# audio-effects

Effects for decoded audio, as plain arithmetic on the `AudioData` of `@/engines/audio-buffer`
(`{ sampleRate, channels: Float32Array[] }`). No Web Audio nodes, no samples, no recorded impulse
responses and no measured data: every effect is written here, tested in Node and sounds the same in
every browser. Each function checks its parameters (a `ToolError` in words for zero, negative, huge
or NaN values), leaves its input alone and returns new arrays.

```ts
import { createBrowserEffectSession, type EffectChain } from '@/engines/audio-effects';

const chain: EffectChain = [
  { effect: 'speed', params: { factor: 0.85 } },
  { effect: 'reverb', params: { size: 0.6, decay: 3, damping: 0.5, mix: 0.35 } },
  { effect: 'limit', params: { ceilingDb: -1 } },
];
const session = createBrowserEffectSession(15 * 60); // takes files up to 15 minutes
const facts = await session.load(file, signal); // decodes on the main thread
const shape = session.plan(chain); // { frames, channels } of the result, before any work
const preview = await session.preview(chain, 30, { bitDepth: '16', signal, onProgress });
const { wav, report } = await session.render(chain, { bitDepth: '16', signal, onProgress });
```

## Effects

| Function                                                         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `filter(audio, { type, frequency, q?, gainDb? })`                | One second-order section per channel. Coefficients from the audio-EQ formulas (bilinear transform, pre-warped corner): `lowpass`, `highpass`, `bandpass` (0 dB at the centre), `lowshelf`, `highshelf` (Q form; slope 1 at Q = 1/√2), `peaking`. Transposed direct form II in double precision. Corners from 10 Hz to 0.49 × the rate, Q 0.1 to 24, gain ±36 dB. `biquadCoefficients`, `magnitudeDb` and `isStable` expose the maths.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `echo(audio, { time, feedback, mix })`                           | A feedback delay per channel: dry × (1 − mix) + echoes × mix, each echo `feedback` times the one before. Delay 1 ms to 2 s, feedback up to 0.95. The result is longer by `echoTailFrames`: until the echoes are 60 dB below the first, at most `MAX_TAIL_SECONDS` (12 s); a tail cut by that bound fades out over its last 0.25 s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `reverb(audio, { size, decay, damping, mix, preDelay?, seed? })` | A feedback delay network: eight delay lines (about 10 to 80 ms, spread by `size`, varied ±7% by `seed`), mixed by an orthogonal 8 × 8 Hadamard matrix. Each line loses 10^(−3·length / (decay·rate)) per pass, so the energy falls 60 dB in `decay` seconds (RT60, 0.1 to 20 s). A one-pole low-pass in each line (`damping`) makes high frequencies die sooner; it has unit gain at 0 Hz. Left feeds lines 1–4, right 5–8, mono all; left and right read the lines through two orthogonal sign patterns, so the sides are decorrelated and mono comes out stereo. The wet level is scaled so a unit impulse gives about unit energy. The result is longer by `reverbTailFrames` (pre-delay plus decay, at most 12 s), and the last quarter of the tail (at most 1 s) fades out. Linear time; feedback values below 1e-20 are set to zero, so silence gives exact silence and a fading tail never reaches denormals. Mono or stereo input only. |
| `ringMod(audio, { frequency, mix })`                             | x · (1 − mix + mix · sin(2π·f·t)): the robot voice at 30 to 100 Hz.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `saturate(audio, { drive })`                                     | tanh(drive · x) / tanh(drive): full scale stays full scale, loud parts are rounded off rather than clipped. Drive 1 to 30.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `gain(audio, { db })`                                            | A fixed gain, −60 to +36 dB.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `limit(audio, { ceilingDb, release?, lookahead? })`              | A look-ahead peak limiter with one gain for all channels: the needed gain is ceiling / peak per frame; the gain used is the minimum over ± look-ahead, released towards 1 with a one-pole curve (default 150 ms), then averaged over the look-ahead (default 5 ms). No sample ends above the ceiling and the gain never jumps, so nothing is hard clipped. Returns `{ audio, report: { acted, maxReductionDb, reducedSeconds } }`. Audio already under the ceiling comes out bit for bit.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `rotate(audio, { period, direction })`                           | Moves the sound around the listener for headphones. The channels are averaged into one source; per frame the angle (0 in front, clockwise: front, right, behind, left) sets equal-power left and right gains from sin(angle), delays the far ear by up to 0.65 ms in proportion to \|sin(angle)\| (linear interpolation), and from behind (by max(0, −cos(angle))) replaces up to 60% of the sound with a 2.5 kHz one-pole low-passed copy and lowers it to 75%. These are simple cues chosen by ear, not a measured model of a head; it is panning, not surround sound. Output is stereo, as long as the input.                                                                                                                                                                                                                                                                                                                                |

Speed and pitch come from `@/engines/audio-buffer` (`changeSpeed`, tape-style; `pitchShift`, length
kept) and are available as chain steps.

## Chains

`EffectStep` is `{ effect, params }` with `effect` one of `filter`, `echo`, `reverb`, `ringMod`,
`saturate`, `gain`, `limit`, `rotate`, `speed`, `pitch`: plain data that goes to a worker.

- `checkChain(chain, sampleRate)`: every step's parameters, at most `MAX_STEPS` (32).
- `chainOutputShape({ frames, channels }, rate, chain)`: the result's length and channel count
  without running anything (speed divides the length, echo and reverb add their tails, reverb and
  rotate make stereo; input over two channels is mixed down to two by `downmixToStereo`, as the
  browser plays it: 5.1 keeps its centre in both sides, quad folds its rear channels in, any other
  count keeps its first two).
- `runChain(audio, chain, { signal, onProgress })`: runs the steps in order, reporting progress for
  the whole chain and looking at the signal between blocks of `BLOCK` frames (speed and pitch run
  as one piece). Each intermediate result is overwritten in place where the effect allows (filter,
  ring modulation, saturation, gain, limiter), so at most the input and two results are held.
  A NaN or infinite sample (possible in a float WAV) is made silent and one beyond ±10,000 is
  clamped before the first step, so it cannot spread through the feedback loops.
  Returns `{ audio, report: { sampleRate, channels, frames, seconds, inputPeak, outputPeak,
limiter? } }`.

## Running in a tool

- `renderEffectsInWorker(audio, chain, { bitDepth }, { returnSource, signal, onProgress })` runs the
  chain and writes the WAV in this engine's worker. The channels are handed over; with
  `returnSource` they come back. Aborting stops the worker.
- `createEffectSession(deps, maxSeconds)` keeps one decoded file between previews and renders and
  sends it to the worker and back, so only one copy lives between renders; after a cancelled render
  it decodes the file again. `createBrowserEffectSession(maxSeconds)` wires it to `decodeAudio` and
  the worker. `preview(chain, start, { seconds = PREVIEW_SECONDS })` renders an excerpt (`excerpt`).
- `checkResultBudget(shape, rate)` refuses a result over the decoded-audio budget of
  `@/engines/audio-buffer` (`RESULT_BUDGET_MINUTES`, about 23 minutes of 48 kHz stereo), saying how
  long it would be. `wavBytes(shape, bitDepth)` is the size of the file it makes.

## Cost

Every effect is linear in the length. Measured in Node on the shared 4-core build machine, five
minutes of 48 kHz stereo: reverb 2.7 s, rotation plus reverb plus limiter 4 s, limiter 0.6 s, ring
modulation plus echo plus limiter 1.3 s; the speed change from `audio-buffer` (windowed-sinc
interpolation) about 8 s and its pitch shift about 11 s.
