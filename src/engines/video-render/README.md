# video-render

Draws frames on a canvas, adds a sound track and writes an MP4 or WebM file, in the browser. A
tool says what each frame shows; the engine decides what this browser can write, encodes, muxes
and reports. Built on `@/engines/video-transcode` (codec strings, the `mp4-muxer`/`webm-muxer`
sink), `@/engines/audio-buffer` (resampling, fades) and `@/engines/media-capture` (the recorder).

```ts
import { fitSoundtrack, renderVideo } from '@/engines/video-render';

const sound = music ? fitSoundtrack(music, seconds, { mode: 'loop', fadeOut: 2 }) : null;
const { blob, report } = await renderVideo({
  width: 1280,
  height: 720,
  frameRate: 30,
  seconds,
  draw: async (context, time, index) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, 1280, 720);
    // … draw what is shown at `time`
  },
  sound, // { sampleRate, channels: Float32Array[] } from decodeAudio, or null
  container: 'mp4', // or 'webm'
  quality: 'standard', // 'small' | 'standard' | 'high', or videoBitrate in bits a second
  maxSeconds: 600,
  signal,
  onProgress: (fraction) => progress(fraction),
  onStart: ({ method, seconds, notes }) =>
    say(method === 'record' ? s.realTime(seconds) : s.encoding),
});
// report: { method, container, mimeType, extension, videoCodec, audioCodec, sound, width, height,
//           frameRate, frames, seconds, bytes, notes }
```

`draw(context, time, index)` gets a `CanvasRenderingContext2D` of the output size that the engine
owns; it may be asynchronous (decode the next picture there). The context's state is saved before
and restored after each call; the pixels stay, so draw the whole frame each time.

## Deciding what to write (pure)

`decideOutput({ container, sound, allowSilent }, capabilities)` returns one of:

- `encode`: WebCodecs, faster than real time. H.264 into MP4; VP9, else VP8 (note `vp8`), into
  WebM. AAC sound into MP4, Opus into WebM.
- `record`: `MediaRecorder` on `canvas.captureStream()`, the sound played into the stream through
  a `MediaStreamAudioDestinationNode` (never to the speakers). Takes as long as the video lasts
  (note `real-time`), skipping frames rather than drifting on a slow machine; cancellable. A WebM
  recording has its length written in afterwards (`setWebmDuration`; note `no-duration` if that
  could not be done safely).
- `refuse`: `no-encoder` (the browser, as probed, has neither a WebCodecs video encoder nor a canvas
  recorder) or `no-sound`
  with `offer`, the other container if it would keep the sound. `refusalError(decision, asked)` is
  the `ToolError` to show.

The rules: a container that cannot hold a picture this browser encodes is swapped for the other
(note `container-changed`). Sound is never dropped unasked: where the asked container cannot keep
it the other is offered (refusal with `offer`), then the real-time recorder is tried, and only with
`allowSilent` is a silent file made (note `sound-dropped`). Without any WebCodecs video encoder,
the recorder, in the asked container where it can. Tested in Node for every combination of
encoders, recorders, containers and choices.

`RenderCapabilities` is plain data: `video` (codec strings accepted at this size and rate),
`audio` (`aac`/`opus` with the sample rate the encoder takes), `recorder` (`withSound` and
`silent` MIME types, best first). `probeRenderCapabilities({ width, height, frameRate, channels })`
fills it with `isConfigSupported` and `MediaRecorder.isTypeSupported`; call it on arrival to say
what will happen before any work. `NO_RENDER_CAPABILITIES` is the empty set.

Nothing is assumed about any browser: every capability is asked for when the page runs. The asking
is split so a browser test can make the very same check. `renderProbeCandidates(input)` (pure)
lists the configurations asked about, which are the ones a render then uses (H.264 Baseline, then
Main and High; VP9; VP8; AAC at 48 and 44.1 kHz; Opus; the recorder types).
`askEncodersInPage(candidates)` asks the browser and uses nothing outside itself, so it can be
passed to Playwright's `page.evaluate`. `capabilitiesFromAnswers(candidates, answers)` (pure) turns
the answers into `RenderCapabilities`. A test then expects what `decideOutput` says for them.

## Timing, sizes and estimates (pure)

- `shapeRender({ width, height, frameRate, seconds }, maxSeconds)`: sides made even (note
  `size-rounded`), whole frames, `seconds` = frames / rate; a length past the cap (at most
  `MAX_SECONDS`, 30 minutes) is a `ToolError`; sides outside `MIN_SIDE`–`MAX_SIDE` (16–3840) or a
  rate outside 1–60 are a `RangeError` (a tool offers only valid ones).
- `frameCount`, `frameTimestamp(index, rate)` (microseconds, from the index, so an hour does not
  drift), `frameDuration` (the gap to the next timestamp), `keyframeInterval` / `isKeyframe`
  (every `KEYFRAME_SECONDS`, 2).
- `videoBitrate(width, height, rate, quality)`: 0.04, 0.08 or 0.16 bits per pixel per frame,
  frames past 30 a second counted at half, between 250 kb/s and 25 Mb/s. Encoders are asked for a
  variable rate, so still pictures come out far smaller. `audioBitrate(channels)`: 96 kb/s a
  channel, two at most. `estimateBytes({ seconds, videoBitrate, audioBitrate })`: an upper
  estimate with 2% and 4 KB for the container.

## Sound (pure)

- `fitSoundtrack(audio, seconds, { mode: 'loop' | 'once', fadeOut })`: exactly the video's length
  in samples, so sound and picture end together. `once` plays it a single time (silence after a
  short sound); `loop` repeats it with a `LOOP_JOIN_SECONDS` fade at each join. Where the sound is
  cut at the end, it fades out over `fadeOut` seconds.
- `toTwoChannels` (5.1 and more mixed down), `prepareSound(audio, rate)` (that, resampled),
  `soundPieces` (planar pieces for an encoder).

## Running (browser)

`renderVideo` runs on the page (the tool's `draw` lives there). WebCodecs: the sound is encoded
first into small packets, each timed by its place in the stream (AAC frames are 1024 samples,
Opus frames are asked for at 20 ms), not by the length a browser reports for it; each frame is drawn, wrapped in a `VideoFrame`, encoded and closed at
once, with at most `MAX_QUEUE` (3) frames waiting; packets are written in time order between the
frames. Aborting the signal stops at the next frame and frees the encoders. H.264 is asked for in the
Baseline profile first, which has no B-frames: an encoder that still hands frames back out of
order (or a muxer that refuses one) stops the render with an error, never a file with holes.

## Limits

The file is assembled in memory: a render is refused once it grows past `maxBytes` (default
`MAX_OUTPUT_BYTES`, 1 GiB). Tools declare `limits` (and `maxSeconds`) that a phone can hold, and
keep only the pictures the current frames need decoded, never all of them at full size.
