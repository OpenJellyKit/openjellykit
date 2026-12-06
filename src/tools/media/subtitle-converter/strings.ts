import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/subtitle-converter', {
  from: 'Input is',
  fromSubtitles: 'Subtitles (detected)',
  fromText: 'Plain text lines',
  to: 'Convert to',
  toSrt: 'SubRip (.srt)',
  toVtt: 'WebVTT (.vtt)',
  toAss: 'ASS/SSA (.ass)',
  toTxt: 'Plain text (.txt)',
  cueSeconds: 'Seconds per line',
  cueSecondsHelp: 'Each line of text becomes one cue this long, one after another.',
  unit: 's',
  inputLabel: 'Subtitles',
  inputPlaceholder: 'Paste or open an .srt, .vtt, .ass or .ssa file',
  outputLabel: 'Converted',
  formatSrt: 'SubRip (SRT)',
  formatVtt: 'WebVTT',
  formatAss: 'ASS/SSA',
  formatTxt: 'plain text',
  converted: (cues: number, from: string, to: string) =>
    `Converted ${pluralize(cues, 'cue')} from ${from} to ${to}.`,
  convertedLossy: (cues: number, from: string, to: string) =>
    `Converted ${pluralize(cues, 'cue')} from ${from} to ${to}. Colours, fonts and positions were dropped: only line breaks, italics, bold and underline carry across formats.`,
  fromLines: (cues: number, to: string) => `Made ${pluralize(cues, 'cue')} in ${to}, one per line.`,
  withSkipped: (summary: string, count: number) =>
    count === 1
      ? `${summary} 1 cue had unreadable timings or ended before it started, and was left out.`
      : `${summary} ${count} cues had unreadable timings or ended before they started, and were left out.`,
  sample: `1
00:00:01,200 --> 00:00:03,900
Morning. The tide is out
earlier than the chart said.

2
00:00:04,300 --> 00:00:07,000
<i>Then we walk to the lighthouse</i> —
before the café opens.

3
00:00:07,600 --> 00:00:10,450
Bring the thermos. ☕ And Léa's map.
`,
});
