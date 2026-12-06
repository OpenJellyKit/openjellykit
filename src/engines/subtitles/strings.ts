import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/subtitles', {
  unrecognised:
    'This does not look like SubRip (SRT), WebVTT or ASS/SSA subtitles: no cue timings were found.',
  noCues: 'No cues with readable timings were found in these subtitles.',
  noEvents: 'This ASS/SSA file has no [Events] section with Start, End and Text columns.',
  badTime: (text: string) =>
    `“${text}” is not a time. Write seconds (2.5, -1.25) or a clock time (00:01:02,500).`,
  emptyTime: 'Enter a time.',
  timeTooLarge: 'That time is too large. Keep it under 10,000 hours.',
  samePoints: 'The two sync points must be at different times in the current file.',
  reversed:
    'These sync points would play the subtitles backwards. The later point must still come after the first one.',
  badDuration: 'The duration of each cue must be more than zero.',
  noLines: 'There is no text to turn into cues.',
});
