# media-capture

Microphone, camera and screen capture with the browser's own `getUserMedia`, `getDisplayMedia` and
`MediaRecorder`. No library. Everything that can be pure is, and is tested in Node with fakes
(`index.test.ts`); the rest needs a browser. The site's Permissions-Policy allows camera,
microphone and display capture for its own origin.

```ts
import {
  audioConstraints,
  browserTypeSupport,
  captureFileName,
  captureProblem,
  createRecorder,
  detectCapture,
  openStream,
  pickRecordingFormat,
} from '@/engines/media-capture';

const problem = captureProblem(detectCapture(), { userMedia: true, recording: true });
if (problem) return <ErrorNotice error={problem} />; // words, never a dead button

const handle = await openStream({ source: 'microphone', constraints: { audio: audioConstraints({}) } });
const recorder = createRecorder(handle.stream, {
  kind: 'audio',
  format: pickRecordingFormat('audio', browserTypeSupport()),
  maxMs: 60 * 60_000,
  maxBytes: 512 * 1024 * 1024,
  onChange: refresh,
});
recorder.start();
// … recorder.pause() / resume() / stop()
const recording = await recorder.done; // { blob, extension, mimeType, durationMs, bytes, reason, error? }
handle.stop(); // every track ends: the camera or microphone light goes off
download(recording.blob, captureFileName('voice', recording.extension, new Date()));
```

## Detecting

- `detectCapture(env?)`: `{ secure, userMedia, screen, recording, webAudio }`. `screen` is false on
  iPhone, iPad and Android browsers, which do not offer `getDisplayMedia`.
- `captureProblem(support, { userMedia?, screen?, recording? })`: the `ToolError` to show in place
  of the controls, or null.

## Streams

- `openStream(request, { signal?, mediaDevices?, pageEvents? })` with
  `{ source: 'microphone' | 'camera' | 'camera-and-microphone', constraints }` or
  `{ source: 'screen', options }`. Returns a `CaptureHandle` `{ stream, source, stopped, stop() }`.
  `stop()` ends every track and is safe to call twice. The handle stops itself on `pagehide`. If
  `signal` aborts while the browser is still asking, the late stream is ended and the call rejects
  with an abort error. Call `stop()` yourself on unmount, on error and before opening another
  device.
- `mapCaptureError(error, source)`: one message per DOMException name (`NotAllowedError`,
  `NotFoundError`, `NotReadableError`, `OverconstrainedError`, `AbortError`, `SecurityError`, and
  Chromium's older names). A refusal says how to allow the device again; a refused screen share
  reads as a cancelled choice. `openStream` already applies it.
- `stopStream(stream)`, `wrapStream(stream, source)` for streams made elsewhere (a mixed stream).
- `listDevices()`, `sortDevices(infos)`, `watchDevices(onChange)`: microphones and cameras. Names
  are hidden until permission is given, so unnamed devices read "Microphone 1", "Camera 2" with
  `named: false`; list again after a stream opens. `watchDevices` follows `devicechange`.
- `videoConstraints({ resolution: 'best' | '1080p' | '720p' | '480p', deviceId?, facing? })`:
  sizes are `ideal`, a device is `exact`, `facing` is used only without a device.
  `audioConstraints({ deviceId?, voice })`: `voice` switches echo cancellation, noise suppression
  and level control together.

## Recording

- `pickRecordingFormat(kind, isTypeSupported, { audio })`: the first of `AUDIO_CANDIDATES` or
  `VIDEO_CANDIDATES` the browser accepts. WebM/Opus comes first (Chromium, Firefox), then MP4/AAC
  (Safari), then Ogg. For video with no sound track pass `{ audio: false }`: it then picks from
  `SILENT_VIDEO_CANDIDATES`, which name no audio codec (Firefox's recorder never finishes a silent
  stream recorded as `vp8,opus`). Null when none is accepted: the browser then chooses.
  `browserTypeSupport()` is the real `MediaRecorder.isTypeSupported`.
- `createRecorder(stream, options)`: `start`, `pause`, `resume`, `stop`, `state`, `canPause`,
  `elapsedMs()` (pauses excluded), `bytes()`, and `done`, which resolves once and never rejects.
  Options: `kind`, `format`, `timesliceMs` (1000), `maxBytes`, `maxMs`, bit rates,
  `stopWhenEnded` (tracks whose ending by itself stops the recording; default all, a screen
  recorder passes only its video track), `onChange`. A cap, an ended track or a recorder error
  stops it cleanly and keeps what was recorded; `reason` says which (`user`, `size-limit`,
  `time-limit`, `track-ended`, `error` with `error` set). A size cap can be passed by up to one
  timeslice of data. If the browser's stop event has not come `STOP_GRACE_MS` (4 s) after
  stopping, the recording settles with what arrived. The recorder never stops the stream's tracks.
- The saved file's container is read from its first bytes (`sniffContainer`), with the recorder's
  reported type as fallback (`settleFormat`). `extensionFor`: WebM `webm`, MP4 `m4a` for audio and
  `mp4` for video, Ogg `ogg`, Matroska `mkv`/`mka`, unknown `bin`. A file is never named for a
  container it is not in. `captureFileName(stem, extension, date)` gives
  `stem-2026-12-05-143022.ext` in local time.
- `recordingToWav(blob, { bitDepth, signal })`: decodes with the browser and writes WAV through
  `@/engines/audio-buffer`, loaded only when called.

## Audio

- `createLevelMeter(stream)`: `{ read() -> { rmsDb, peakDb }, resume(), close() }` on an
  `AnalyserNode`, or null without Web Audio. On iOS the audio clock may wait for a tap: call
  `resume()` from one.
- `createAudioTap(stream, { size = 2048 })`: `{ sampleRate, size, read() -> Float32Array, resume(),
close() }`, the latest `size` raw samples (a power of two from `MIN_TAP_SIZE` to `MAX_TAP_SIZE`)
  for analysis that needs more than a level, such as a pitch. `read()` refills one buffer. Null
  without Web Audio, without an audio track, or when the browser refuses the graph.
- `SilenceWatch(afterMs = NO_SOUND_MS)`: `push(levelDb, now)` is true once an input has read as
  digital silence (`SILENCE_DB`) for `afterMs`, 2.5 s by default. A working microphone never
  does; a muted one, or an audio clock still waiting for a tap, does. `NO_SOUND_NOTICE` holds the
  words to show then (`message`, `hint`).
- Pure maths: `rmsOf`, `peakOf`, `toDbfs` (floored at `SILENCE_DB`, -100), `meterFraction(db,
floorDb = -60)`, `bytesToSamples`.
- `combineStreams(videoTracks, audioStreams)`: one stream with a single audio track, mixing several
  sources with Web Audio (a recording keeps one audio track). `close()` releases the mixer only.

## Frames

- `grabFrame(video, { mirror })`: the current frame at the camera's real resolution, flipped only
  when asked. `fitFrame(w, h)` scales down evenly to stay within `MAX_FRAME_PIXELS` (the iPhone
  canvas ceiling) and `MAX_FRAME_SIDE`.

## Browser notes

- iOS Safari: start capture from a tap; preview `<video>` needs `playsInline` and `muted`.
- Safari records MP4 (newer versions may accept WebM and then record it); Firefox cannot record
  MP4. System or tab audio in a screen recording is offered only by Chromium browsers.
- Playwright's WebKit on Linux, which CI runs, has `getUserMedia` and `getDisplayMedia` but no
  `MediaRecorder`, so the recorders show `noRecorder` there. A tool's browser tests start from
  `captureChoice` in `e2e/support.ts`, which proves the supported path where the browser has what
  the tool needs and the refusal where it does not (see `docs/ADDING_A_TOOL.md`, tool.e2e.ts).
