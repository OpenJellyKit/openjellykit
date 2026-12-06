# subtitles

Reads, writes and retimes subtitle files: SubRip (`.srt`), WebVTT (`.vtt`) and ASS/SSA
(`.ass`, `.ssa`). Pure TypeScript, no dependencies, no DOM.

Used by `media/subtitle-converter` and `media/subtitle-sync-shifter`; meant for any later tool
that reads or writes captions (burning subtitles in, transcription output).

## The cue model

```ts
type Cue = { start: number; end: number; text: string }; // whole milliseconds
```

`text` uses `\n` for line breaks and only `<i>`, `<b>`, `<u>`, always balanced. That is what all
three formats can express; colours, fonts, positions, voices and karaoke timing are dropped when
a file goes through the model. To keep them, retime in place instead (below).

## API

| Function                                                | Does                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `detectSubtitleFormat(text)`                            | `'srt' \| 'vtt' \| 'ass' \| null`                                                                             |
| `parseSubtitles(text, format?)`                         | `{ format, cues, skipped }`. Throws `ToolError` for non-subtitles or no readable cues.                        |
| `writeSubtitles(cues, 'srt'\|'vtt'\|'ass'\|'txt')`      | Text of the file. `txt` is one line per cue, no timings.                                                      |
| `cuesFromLines(text, durationMs)`                       | Each non-empty line becomes a cue, back to back.                                                              |
| `retimeSubtitles(text, map, format?)`                   | Moves every time through `map`, changing nothing else in the file. `{ format, text, cues, dropped, clamped }` |
| `mapCues(cues, map)`                                    | The same on cues: `{ list, cues, dropped, clamped }`                                                          |
| `offsetMap(ms)` / `syncPointMap({from1,to1,from2,to2})` | Time maps: a constant shift, or the line through two sync points (fixes drift).                               |
| `parseTimestamp(text)` / `formatTimestamp(ms, style)`   | One subtitle time, read or written in a format's style.                                                       |
| `parseTimeInput(text)`                                  | A signed time a person typed: `2.5`, `-1,25`, `90s`, `-00:00:01,200`.                                         |
| `FORMAT_EXTENSIONS`, `FORMAT_MIME`                      | File extension and media type per output format.                                                              |

Cues that a time map would end at or before zero are removed (`dropped`); cues that would start
before zero start at zero (`clamped`). Retiming keeps line endings and a byte order mark, and
renumbers SRT cues when some are removed.
