import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const seconds = (ms: number) => `${formatNumber(Math.abs(ms) / 1000, 3)} s`;

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/subtitle-sync-shifter', {
  mode: 'Method',
  modeOffset: 'Shift by an amount',
  modePoints: 'Two sync points',
  offset: 'Shift by',
  offsetHelp:
    'Seconds (2.5) or a time (00:00:02,500). Positive shows subtitles later, negative earlier.',
  point1From: 'An early line is now at',
  point1To: 'It should be at',
  point2From: 'A late line is now at',
  point2To: 'It should be at',
  pointsHelp:
    'Read the times from your player: when an early and a late line appear now, and when they should.',
  timePlaceholder: '00:00:00,000',
  output: 'Save as',
  outputKeep: 'Same format, everything else kept',
  outputSrt: 'SubRip (.srt)',
  outputVtt: 'WebVTT (.vtt)',
  outputAss: 'ASS/SSA (.ass)',
  inputLabel: 'Subtitles',
  inputPlaceholder: 'Paste or open an .srt, .vtt, .ass or .ssa file',
  outputLabel: 'Retimed',
  enterPoints: 'Enter both sync points: when each of two lines appears now, and when it should.',
  pointError: (which: string, message: string) => `${which}: ${message}`,
  unchanged: (cues: number) =>
    `${pluralize(cues, 'cue')} read. The shift is zero, so no time changed.`,
  later: (cues: number, ms: number) => `Moved ${pluralize(cues, 'cue')} ${seconds(ms)} later.`,
  earlier: (cues: number, ms: number) => `Moved ${pluralize(cues, 'cue')} ${seconds(ms)} earlier.`,
  stretched: (cues: number, percent: number) =>
    `Retimed ${pluralize(cues, 'cue')} through the two sync points: the gaps between them are now ${formatNumber(percent, 3)}% of what they were.`,
  withDropped: (summary: string, count: number) =>
    count === 1
      ? `${summary} 1 cue would have ended before the video starts and was removed.`
      : `${summary} ${count} cues would have ended before the video starts and were removed.`,
  withClamped: (summary: string, count: number) =>
    count === 1
      ? `${summary} 1 cue now starts at zero instead of before it.`
      : `${summary} ${count} cues now start at zero instead of before it.`,
  sample: `WEBVTT

1
00:00:02.000 --> 00:00:04.500
The ferry leaves at seven.

2
00:00:05.100 --> 00:00:08.000 line:85%
<i>Seven?</i> I thought it was eight —
the timetable changed in spring.

3
00:00:08.600 --> 00:00:11.200
Then we run. 🏃 Vite !
`,
});
