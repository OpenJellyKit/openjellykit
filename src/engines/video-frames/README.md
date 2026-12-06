# video-frames

Picks frames out of a video file with the browser's own decoder, plus the arithmetic around it.
No FFmpeg and no library: a hidden, muted, inline `<video>` on a `blob:` URL is sought to each
time, and the frame is drawn once it is really on show. Import from `@/engines/video-frames`.

## Opening a video (browser main thread)

```ts
const video = await openVideo(file, { signal }); // { duration, width, height, … }
try {
  const canvas = await video.frameAt(12.5, { width: 640, height: 360 }); // a canvas of its own
  for await (const frame of video.frames(times, { width, height, signal, onProgress })) {
    // frame.canvas is reused for the next frame: encode or copy it before moving on.
  }
} finally {
  video.close(); // releases the element and revokes the URL
}
```

| Member                        | Does                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `duration`, `width`, `height` | Seconds (always finite and above 0) and the picture size.                                                                  |
| `seek(time, signal?)`         | Seeks to `time` clamped to the video and resolves once that frame is on show. Seeks run one at a time, in the order asked. |
| `draw(context, x, y, w, h)`   | Draws the frame on show now.                                                                                               |
| `frameAt(time, options?)`     | Seeks and draws onto a new canvas (default: the video's size). Release it when done.                                       |
| `frames(times, options?)`     | Async iterator: one frame per time, drawn on one reused canvas, with `onProgress` and `signal`.                            |
| `close()`                     | Stops decoding, removes the element, revokes the URL. Safe to call twice.                                                  |

"On show" means: `seeked` has fired, the element has the current frame, and then either the
`requestVideoFrameCallback` callback has fired (where the browser has it) or two paints have
passed. Seeking to exactly `duration` often shows nothing, so every time is clamped to
`lastFrameTime(duration)`, one 30 fps frame short of the end.

Errors are `ToolError`s in plain words: a file this browser cannot play (with a detail saying the
same file may work in another browser), sound with no picture, a length that cannot be found (a
recording with no stated length is first sought far past its end, which makes the browser find
it), and a seek that never finishes (naming the time). Every wait has a timeout (`timeoutMs`,
default 30 s) and stops at once on `signal`.

`openVideoWith(blob, env)` is the same with the browser parts passed in; the tests use it with a
stand-in element.

## Planning (anywhere)

| Function                                                                                     | Does                                                                                        |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `lastFrameTime(duration)`, `clampTime(t, duration)`                                          | The latest safe time; a time kept inside the video.                                         |
| `clipRange(duration, start, end)`                                                            | The part to use from options in seconds; `end` 0 means the end. `ToolError` when empty.     |
| `spreadTimes(start, end, n)`                                                                 | `n` times, both ends included.                                                              |
| `centredTimes(start, end, n)`                                                                | The middles of `n` equal parts: a contact sheet's choice.                                   |
| `intervalTimes(start, end, every, max)`                                                      | Every `every` seconds; `ToolError` past `max` frames, before the list is made.              |
| `checkFrameCount(n, max)`                                                                    | The same refusal for a count.                                                               |
| `fitWidth(size, maxWidth)`, `scaleSize(size, factor)`                                        | Output sizes, never enlarged, at least 1 px.                                                |
| `checkCanvasSize(size, maxPixels)`                                                           | `ToolError` past an area or 16,384 px a side. Pass `maxCanvasPixels()` from `image-canvas`. |
| `checkFrameMemory(count, size, maxPixels)`                                                   | `ToolError` when that many frames held at once is too much.                                 |
| `gridLayout({ count, columns, cellWidth, aspect, gap, padding, labelHeight, headerHeight })` | Every cell, label line and the header of a contact sheet, and the sheet's size.             |
| `formatTimecode(t, decimals)`, `timecodeForName(t)`                                          | `1:02:03.250` for people; `01h02m03.250s` for file names.                                   |
| `fitText(text, maxWidth, measure)`                                                           | The longest start of a text that fits, with an ellipsis, cut between whole characters.      |

The browser decides what plays: H.264 MP4 and WebM (VP8, VP9) open everywhere current; HEVC, AV1,
AVI, MKV and others depend on the browser and system.
