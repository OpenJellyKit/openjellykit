import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'subtitle-sync-shifter',
  category: 'media',
  title: 'Subtitle Sync Shifter and Timing Fixer',
  description:
    'Fix out-of-sync subtitles: shift every SRT, VTT or ASS timing by a set amount, or stretch them between two sync points to cure drift.',
  intro:
    'When every line appears a little too early or too late, enter the difference and the whole file moves by it. When the lines start in sync and drift further out as the film goes on, which happens when subtitles were timed for a different frame rate or cut, give two sync points instead: when an early line and a late line appear now, and when they should. Every timing in between is moved in proportion.\n\nIn its own format the file is changed only where a time is written, so styles, positions, notes and comments stay exactly as they were. You can also save the result as SRT, WebVTT or ASS.',
  keywords: [
    'subtitles out of sync',
    'delay subtitles',
    'offset srt',
    'resync subtitles',
    'subtitle delay',
    'fix subtitle timing',
    'srt shift',
    'vtt offset',
    'frame rate drift',
    'captions late',
  ],
  related: [
    'media/subtitle-converter',
    'media/burn-subtitles',
    'media/speech-to-text',
    'media/trim-video',
    'media/video-metadata',
  ],
  howItWorks: [
    'The file’s format is recognised and every cue time is read to the millisecond: SRT and WebVTT timing lines, WebVTT karaoke timestamps, and ASS Dialogue and Comment lines.',
    'A shift adds the same amount to every time. Two sync points define a straight line through them, so a cue halfway between the points moves by halfway between the two corrections.',
    'A cue that would end before zero is removed, and one that would start before zero starts at zero. The note under the result counts both, and SRT cues are renumbered.',
    'Everything else in the file is written back untouched, including line endings, unless you choose to save it in another format.',
  ],
  faq: [
    {
      q: 'How do I find the right sync points?',
      a: 'Play the video and note when an early line should appear, then do the same for a line near the end. Enter where each line is now in the file (or when it shows up in your player) and when it should be. Points far apart give the most accurate result.',
    },
    {
      q: 'Should I use a shift or two sync points?',
      a: 'If the subtitles are off by the same amount all the way through, a shift is enough. If they get worse as the video goes on, the timing has drifted, and two sync points fix that too.',
    },
    {
      q: 'Which formats does it read?',
      a: 'SubRip (.srt), WebVTT (.vtt) and ASS/SSA (.ass, .ssa), detected from the text, in files up to 5 MB. Plain text without timings cannot be shifted.',
    },
    {
      q: 'Does the file leave my device?',
      a: 'No. The times are rewritten in your browser as you type, and nothing is uploaded or stored.',
    },
  ],
  accepts: {
    kinds: ['application/x-subrip', 'text/vtt', 'text/x-ssa'],
    maxFiles: 1,
    action: 'Shift timings',
    intent: 'edit',
    relevance: 60,
  },
  produces: { kinds: ['application/x-subrip', 'text/vtt', 'text/x-ssa'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
