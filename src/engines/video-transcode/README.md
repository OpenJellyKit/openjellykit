# video-transcode

Cuts, turns, mutes and re-encodes videos in the browser, with no FFmpeg: the browser's own codecs
(WebCodecs) for decoding and encoding, `mp4box` to read MP4/MOV sample tables, `mp4-muxer` and
`webm-muxer` to write. Two kinds of operation:

- **Lossless** (every browser, no WebCodecs): samples are copied from the source untouched into a
  new MP4. Mute (drop the sound track), rotate (write the turn into the track's matrix; players
  apply it) and fast cut (start at the keyframe at or before the chosen time).
- **Re-encode** (WebCodecs): decode → transform → encode → mux, for an exact cut, a flip, a
  rotation baked into pixels, scaling, cropping, a new frame rate or bit rate, and speed changes.

```ts
import {
  inspectVideo,
  makeRequest,
  planJob,
  runVideoJob,
  videoCapabilities,
} from '@/engines/video-transcode';

const facts = await inspectVideo(file, { signal }); // SourceFacts (worker + <video>)
const request = makeRequest({ start: 12.5, end: 40, cut: 'fast' });
const caps = await videoCapabilities(file, facts, request); // asks the browser
const plan = planJob(facts, request, caps); // pure; throws ToolError
// plan.start is the real start (a keyframe for a fast cut); plan.notes say why; plan.estimatedBytes
const blob = await runVideoJob(file, facts, plan, { signal, onProgress });
```

## Planning (pure, anywhere)

`planJob(facts, request, capabilities) → Plan` decides everything and explains it:

| Field                        | Says                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `video.mode`                 | `copy` (with the matrix to write) or `encode` (codec string, size, bit rate, rate, transform)      |
| `audio.mode`                 | `copy`, `encode` (codec, rate, channels, tempo, `from: 'samples' \| 'pcm'`) or `drop` (with `why`) |
| `source`                     | `samples` (mp4box → `VideoDecoder`) or `element` (frames from a playing `<video>`: slower)         |
| `container`, `mime`          | `mp4` or `webm`                                                                                    |
| `start`, `end`               | The source range used; `start` is the keyframe for a fast cut. `requestedStart` is what was asked. |
| `lossless`, `outputDuration` | Whether nothing is decoded; the result's length (speed applied).                                   |
| `estimatedBytes`             | From the source's bit rates (copy) or the chosen ones (encode).                                    |
| `notes`                      | `PlanNote` codes to word: `start-moved`, `exact-cut`, `flip`, `not-mp4`, `audio-not-encodable`…    |

`JobRequest` (`makeRequest(partial)` fills the neutral defaults): `start`, `end`, `cut: 'fast' |
'exact'`, `audio: 'keep' | 'drop'`, `rotate` (clockwise, added to the file's own), `flip`,
`bakeRotation`, `size` (final, after turning), `crop` (on the picture as shown before `rotate`),
`frameRate`, `videoBitrate`, `speed` (0.25 to 4), `speedAudio: 'keep-pitch' | 'change-pitch'`,
`container: 'auto' | 'mp4' | 'webm'`, `videoCodec: 'auto' | 'avc' | 'vp9' | 'vp8'` (a named codec
sets the container, forces re-encoding of a picture in another codec, and fails with
`noEncoder` where this browser lacks it), `reencode` (re-encode even when a copy would do).

### Reshaping and retiming

- **Scaling**: `fitSize(shown, { width, height }, { keepAspect, upscale })` gives the `size` to
  ask for: the shape kept unless `keepAspect: false`, never larger than the source unless
  `upscale` (it says `limited`), even sides.
- **Cropping**: `crop` is a rectangle in the pixels of the picture as shown; it is applied before
  scaling. `centredCrop(width, height, 9, 16)` gives the largest centred rectangle of a ratio;
  `fitCrop` makes any typed rectangle safe (inside, whole, even).
- **Frame rate**: `frameRate` only lowers the rate, by dropping frames by timestamp; a rate at or
  above the source's keeps every frame (note `frame-rate-kept`). `outputFrameRate` says what a
  request gives. A speed-up past `MAX_OUTPUT_RATE` (60, or the source's own if higher) drops
  frames to it (`frame-rate-capped`); a slow-down shows each frame longer, never twice.
- **Bit rate**: `videoBitrate`, or `planToSize(facts, request, caps, bytes)`, which plans the sound
  first and gives the picture what is left (with a 5% margin), says `poor` below `bitrateFloor`
  for the output's size and rate, and refuses a size below `MIN_VIDEO_BITRATE` naming the
  smallest that could work.
- **Speed**: frames are retimed (timestamps divided by `speed`); the sound is dropped
  (`audio: 'drop'`), time-stretched with its pitch kept (`timeStretch` from
  `@/engines/audio-buffer`), or resampled so its pitch moves with the speed (`changeSpeed`).
- **Codec choice**: `outputChoices(facts, request, caps)` lists H.264/MP4, VP9/WebM and VP8/WebM
  with whether this browser can make each, why not (`no-webcodecs`, `no-encoder`,
  `cannot-decode`) and whether the sound would be lost.

The output is chosen by asking, never assuming: MP4 with H.264 where an H.264 encoder exists and the
sound can be copied (AAC or Opus) or encoded as AAC; otherwise WebM with VP9 or VP8 and Opus;
otherwise video only, with the note `audio-not-encodable`; with no encoder at all, a `ToolError`
that names what still works (the lossless operations). Sound that needs no change and fits MP4 is
copied, not re-encoded. The file's rotation stays a setting when MP4 is re-encoded without
drawing; anything drawn (flip, crop, size, baked rotation, WebM) bakes the whole turn into pixels.

`Capabilities` is plain data, so the planner is tested in Node across browsers (Chromium, Safari
without audio encoders, Firefox without AAC, Firefox for Android without WebCodecs).
`videoCapabilities(file, facts, request)` fills it in a browser with `isConfigSupported` (H.264
High, Main, Baseline at the right level; VP9; VP8; AAC; Opus; hardware preferred where offered),
then proves each video encoder it would use with `proveVideoEncoder`: six small frames encoded
and decoded back, every one within `PROOF_SECONDS` (6). Some browsers accept a configuration and
then fail every frame (WebKit on Linux without its encoder plugins) or never answer; such an
encoder is left out and `encoderFailedTest` is set, so the plan refuses in words
(`cannotReencode`, saying the test encode failed) before any work starts. Proofs are kept for the
visit (one cut short by the 10 s budget of a whole check is asked again).

## Running (browser)

`runVideoJob` runs in this engine's worker. Lossless plans read only the samples they copy, by
offset, a few megabytes at a time. Re-encoding feeds a video decoder or encoder only while its
queue holds fewer than four chunks (sixteen for sound), closes every `VideoFrame` and `AudioData` as soon as it is used, preserves each
frame's own timestamp (variable frame rate included) unless a rate is fixed, puts a keyframe at
least every `KEYFRAME_INTERVAL` (2) seconds, and keeps sides even. Progress comes from timestamps.
Aborting the signal terminates the worker, which frees everything. An encoder that fails with the
hardware preferred is tried once more without.

Nothing an encoder returns is lost: an error while writing a chunk (thrown inside the codec's
output callback, where the browser would only log it) fails the job in words, and after a flush
the pipeline waits for any output still on its way. Encoders with B-frames (Firefox's H.264 on
Linux) hand chunks over in decode order with presentation times out of order; `DecodeOrder`
holds one group of pictures at a time and gives each chunk a decode time that rises and never
passes its presentation time, moving every time forward by the reordering delay, which the
track's edit list then takes off again (`encodeVideo` returns it).

A `Watchdog` stops a pipeline that goes `STALL_SECONDS` (20) without a frame decoded or encoded:
it closes the decoder and encoder, settles every pending wait (flushes, reads, the next page
frame), and the job ends in `codecsStalled`, whose detail says what still works (the lossless
operations). Time the page spends suspended (a phone switched to another app: a gap of five
seconds or more between the watchdog's looks at the clock) is not counted against the codecs. A ToolError loses its detail on the way back from the worker; `runVideoJob` puts
this engine's details back.

Files the engine cannot demux (WebM, fragmented MP4, AVI…) but the browser can play are read from
a `<video>` on the page at a fixed rate (the file's, or 30 fps; at most 60), with the sound decoded
by `@/engines/audio-buffer`; slower, and the plan says so (`slow-source`). `elementFrameTimes(plan)`
gives the source times sought: one per output frame, so a speed change neither repeats frames nor
seeks more than it keeps.

## Timing and sync

`copyTiming` writes decode times from zero and an MP4 edit list (`edts`) that says which media
time is shown first, so a cut is exact even when samples start earlier: the keyframe before a
cut, B-frame reordering, an audio packet straddling the cut, encoder priming. Audio keeps
`AUDIO_PREROLL` (0.1 s) of packets before the cut, hidden by the edit, so the decoder starts clean.
Every track is cut at the same source time, so picture and sound stay in sync by construction (the
tests check it frame by frame). Re-encoded tracks start at zero: the frame on show at the cut
becomes the first frame.

## Tables and geometry (pure)

`makeTable`, `presentationTime`, `keyframeTimes`, `keyframeAtOrBefore`, `videoRange` (from the
keyframe through every sample decoded before the last frame shown), `audioRange`, `copyTiming`,
`editStart` (reads a source edit list), `frameSlots`, `outputTime`. `rotationMatrix`,
`rotateMatrix`, `describeMatrix`, `matrixFromFixed`, `frameTransform` (canvas transform for crop,
turn, mirror and scale), `rectToCoded`, `evenSize`. `avcLevel` (table A-1), `avcCodecString`,
`vp9CodecString`, `chooseBitrate`.

## Writing

`createSink(container, video, audio)` over mp4-muxer and webm-muxer, fed raw samples with times in
seconds; output is collected in pieces (`PieceWriter`), then `finishMp4` adds the edit lists, sets durations and moves the index in front of the media (fast start). `writeVideoFile` writes a whole file from samples (tests and browser tests build their fixtures with it).

Test clips for a tool's `tool.e2e.ts`: `encodeClipInPage` (pass it to `page.evaluate`) encodes a
clip in the browser under test, left half red, right half blue, a white square moving along the
top, so a crop or a scale can be checked by its pixels; `clipFromEncoded` makes it an MP4.
`syntheticClip` is an MP4 of samples that are not real pictures, for paths that only copy.

## Repeat, boomerang, volume and overlays

Optional request fields, absent from `DEFAULT_REQUEST` (so `makeRequest({})` plans as before),
each in files of its own: `extras.ts` (planning), `repeat.ts` (timing, pure), `reverse.ts`
(backward pass), `gain.ts` (level, pure).

- **`repeat`** (1 to `MAX_REPEAT`, 100): the range played that many times. Copied (fast cut, MP4/MOV,
  every browser, note `repeat`): the video samples are written again with shifted times; the
  range is closed under B-frame reordering (`repeatVideoRange`; an open group of pictures is
  refused with `repeatOpenGop`), so a pass may end up to a frame after the end asked for. Copied
  sound is tiled packet by packet (`repeatAudioTiming`): each pass takes the packets whose middle
  falls inside it, so every seam is within half a packet of its picture and the error never adds
  up. Re-encoded: the pass is encoded once and its chunks written again (`recordingSink`); sound
  that is re-encoded is fed once per pass, starting at the exact sample its picture starts at.
  The result is refused before reading above `MAX_REPEAT_OUTPUT_BYTES` (512 MB) or
  `MAX_REPEAT_OUTPUT_SECONDS` (an hour). `plan.repeat` is `{ count, boomerang, pass }`;
  `plan.outputDuration` is the whole; `passShape(plan, table)` is the layout the runner uses.
- **`boomerang`**: forwards, then backwards (note `boomerang`); re-encodes, so needs WebCodecs and
  an index this browser can decode (`boomerangNeedsIndex` otherwise; repeating still works). The
  backward pass decodes one group of pictures at a time from the end, holds its frames at output
  size and encodes them last first; it turns on the last frame and comes back to the second, so a
  unit loops without a stall (`boomerangSpan`). Limits, checked before reading: at most
  `BOOMERANG_MAX_SECONDS` (60) of source, pictures over `BOOMERANG_MAX_SIDE` (1280 px) made
  smaller (`boomerang-scaled`), one group's frames within `BOOMERANG_FRAME_BUDGET` (256 MB) or
  `boomerangKeyframes`. Not with a speed or frame-rate change. Sound is reversed with the picture
  where an audio encoder exists (`audio-reversed`), else dropped (`audio-not-encodable`).
- **`audioGain`** (dB, `MIN_GAIN_DB` -40 to `MAX_GAIN_DB` +30) and **`gainGuard`** (default on):
  only the sound is re-encoded; a copyable picture is copied byte for byte (`audio-gain`). The
  decoded sound is measured first; with the guard a boost stops where the loudest sample reaches
  `GAIN_CEILING_DB` (-1 dBFS); without it, samples past full scale are clipped and counted.
  `runVideoJob(…, { onReport })` hands back a `JobReport`: `{ audio: { requestedDb, appliedDb,
limited, peakDb, clippedSamples } }`. No AAC encoder: the MP4 takes Opus (`audio-opus-in-mp4`).
  No sound (`noSoundForGain`) or no audio encoder (`cannotEncodeSound`): a `ToolError`.
- **`overlays`**: `VideoOverlay[]`, `{ start, end, x, y, width, height, image: ImageBitmap }`, at
  most `MAX_OVERLAYS` (100). Each image is drawn over every frame whose output time (of one pass)
  falls in `[start, end)`, at its rectangle in output pixels (after rotation, crop and scaling).
  Re-encodes (`overlays`). The engine composites images; laying out text is the tool's.

## Joining clips

`concat.ts` (planning and timing, pure), `concat-run.ts` (the runner), `concat-encode.ts`
(WebCodecs, loaded only when a plan re-encodes), `concat-page.ts` (the page's side: reading clips,
asking about codecs, feeding the worker), `poster.ts` (a first-frame still). `index.ts` only
re-exports them, and the worker client they share with the single-file jobs lives in `client.ts`,
so a page that joins nothing carries none of this. For the same reason the planner adds no words
to the engine's table: a refusal is a `ConcatRefusal`, a `ToolError` with the engine's sentence
for one file and the problem as data (`problem.code`, `problem.clip`), for the tool to word.

```ts
import { inspectClip, prepareConcat, runVideoConcat } from '@/engines/video-transcode';

const clips = await Promise.all(files.map((file) => inspectClip(file))); // facts + SpliceFacts
const plan = await prepareConcat(files, clips, {
  size: 'first',
  framing: 'fit',
  audio: 'keep',
  container: 'auto',
});
// plan.lossless, plan.obstacles (why not), plan.width × plan.height, plan.outputDuration, plan.notes
const blob = await runVideoConcat(files, clips, plan, {
  signal,
  onProgress: (fraction, clip) => {},
});
```

- **Copied** (every browser, nothing decoded): when `copyObstacles(clips, request)` is empty. Every
  clip must be an MP4 or MOV in one copyable codec with the same coded size, rotation and decoder
  configuration (`avcC`/`hvcC`/`av1C`, compared byte for byte), start on a keyframe that resets
  the decoder (an IDR picture, read from the first sample's NAL units; `startsOnResetFrame`), show
  no frame before that keyframe, and hide none by its edit list (a clip trimmed on a phone).
  Frame rates may differ: each sample keeps its own length. `concatVideoTiming` continues the
  decode times from clip to clip and shows every frame `delay` later (the deepest B-frame
  reordering of any clip), so each clip's first frame lands exactly where the one before ended;
  the track's edit starts playback at `delay`.
- **Copied sound**: when every clip has AAC or Opus with one configuration, and together they lack
  no more than `CONCAT_AUDIO_SLACK` (40 ms) of it. Packets are tiled clip by clip
  (`concatAudioTiming`): each clip gives the packets whose middle falls inside it, written back to
  back, so every join is within half a packet of its picture and the error never adds up.
- **Sound re-encoded, picture still copied**: when a clip has no sound, the sound differs from
  clip to clip, or a clip's sound is shorter than its picture. One `AudioEncoder` takes every
  clip's sound in turn, placed by its timestamps and cut or padded with silence to exactly its
  picture's length, counted in samples from the start of the output so rounding never drifts.
  Without an audio encoder: sound that only falls short is copied with the gap held (note
  `audio-gaps`), anything else is left out (`audio-not-encodable`).
- **Re-encoded**: otherwise. The canvas is `concatCanvas` (the first clip's, the largest clip's,
  1080p or 720p turned as the first clip is; even sides). `clipTransform` draws each clip turned
  as its file says, whole between bars (`fit`) or filling the frame (`fill`). One `VideoEncoder`
  encodes all the clips as one stream, each starting on a keyframe; each clip has its own decoder
  (`VideoDecoder` from its samples, or a `<video>` on the page for files this engine cannot
  demux). Frames an edit list hides are decoded and left out. MP4 (H.264, AAC) where it can be
  made, else WebM (VP9 or VP8, Opus), as for a single file.
- `inspectClip` returns `SpliceFacts` with the facts: what the tables say about following another
  clip (length from first frame shown to the end of the last, reordering, the configuration's
  fingerprint, where the sound starts and ends against the picture). `prepareConcat` asks the
  browser about codecs only when the join needs them. A plan over `MAX_CONCAT_OUTPUT_BYTES`
  (1 GB) is refused before reading. `clipStill` gives a small JPEG of a clip's first frame,
  decoded in the worker (no `<video>`), or null.

## Limits

The output is assembled in memory. Tools declare `limits` that fit a phone (state the ceiling;
refuse above it before reading). Copying holds about the output's size; re-encoding holds the
encoded output plus a few frames. Sound that is retimed or resampled is held whole, within
`@/engines/audio-buffer`'s budget. Other tracks (subtitles, timecode), chapters and tags (date,
place) are not copied.

Used by `media/trim-video`, `media/mute-video`, `media/rotate-flip-video`, `media/compress-video`,
`media/video-converter`, `media/crop-video`, `media/resize-video`, `media/video-speed-changer`,
`media/video-merger`.
