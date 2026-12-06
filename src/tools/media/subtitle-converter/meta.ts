import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'subtitle-converter',
  category: 'media',
  title: 'Subtitle Converter for SRT, VTT and ASS',
  description:
    'Convert subtitles between SRT, WebVTT and ASS/SSA, extract the dialogue as plain text, or turn lines of text into timed cues.',
  intro:
    'Paste or open a subtitle file and get the same cues in another format: SubRip (.srt) for most players and editors, WebVTT (.vtt) for web video, or ASS/SSA (.ass) for styled subtitles. The input format is recognised by itself, timings are converted exactly to each format’s precision, and italics, bold and underline are carried across.\n\nIt also works in two directions with plain text: keep only the spoken lines as a transcript, or give a list of lines a fixed duration each to start a new subtitle file.',
  keywords: [
    'srt to vtt',
    'vtt to srt',
    'ass to srt',
    'ssa to srt',
    'srt to ass',
    'webvtt',
    'subrip',
    'captions',
    'closed captions',
    'subtitles to text',
    'transcript from srt',
  ],
  related: [
    'media/subtitle-sync-shifter',
    'media/burn-subtitles',
    'media/speech-to-text',
    'media/trim-video',
    'media/video-metadata',
  ],
  howItWorks: [
    'The format is recognised from the text: a WEBVTT header, an ASS [Events] section, or SubRip’s numbered “start --> end” lines.',
    'Every cue is read into a start time, an end time and its text, with tags reduced to line breaks, italics, bold and underline.',
    'The cues are written out in the chosen format: comma milliseconds for SRT, dot milliseconds for WebVTT, centiseconds and a default style for ASS.',
    'From plain text, each non-empty line becomes one cue of the length you choose, placed one after another from zero.',
  ],
  faq: [
    {
      q: 'Is any styling lost in the conversion?',
      a: 'Line breaks, italics, bold and underline are kept. Colours, fonts, on-screen positions, WebVTT voices and regions, and ASS effects are not, because the formats cannot express each other’s styling. The tool says so under the result when it applies.',
    },
    {
      q: 'Which ASS/SSA files can it read?',
      a: 'Both ASS (v4+) and older SSA (v4) files, following the column order in their [Events] Format line. Comment lines and vector drawings are left out; dialogue text with commas in it is read correctly.',
    },
    {
      q: 'Why are some cues missing from the result?',
      a: 'A cue whose timing line cannot be read, or which ends before it starts, is left out, and the note under the result counts how many. Fix those timings in the source and convert again to keep them.',
    },
    {
      q: 'Are my subtitles uploaded anywhere?',
      a: 'No. The conversion runs in your browser as you type, and the text never leaves your device. Files up to 5 MB, far larger than a feature film’s subtitles, are accepted.',
    },
  ],
  accepts: {
    kinds: ['application/x-subrip', 'text/vtt', 'text/x-ssa', 'text/plain'],
    maxFiles: 1,
    action: 'Convert subtitles',
    intent: 'convert',
    relevance: 70,
    bestFor: ['application/x-subrip', 'text/vtt', 'text/x-ssa'],
  },
  produces: { kinds: ['application/x-subrip', 'text/vtt', 'text/x-ssa', 'text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
