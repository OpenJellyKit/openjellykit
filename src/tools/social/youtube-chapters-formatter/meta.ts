import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'youtube-chapters-formatter',
  category: 'social',
  title: 'YouTube Chapters Formatter',
  description:
    'Turn rough timestamp notes into a clean chapter list for a video description, and check it against the rules YouTube sets.',
  intro:
    'Paste the timestamps you jotted down while editing, in whatever shape they came: “Intro - 0:00”, “[2:15] Setup”, “1:02:30 | Q&A”. The tool finds the time on each line, sorts the chapters, writes them in the form YouTube reads (time first, then the title) and lets you pick the separator and how times are written.\n\nIt then checks the list the way YouTube does before it shows chapters: the first one at 0:00, at least three of them, and none shorter than ten seconds. Give it the video length and it also checks the last chapter and spots times past the end.',
  keywords: [
    'video chapters',
    'timestamps',
    'youtube timestamps',
    'description chapters',
    'chapter markers',
    'key moments',
    'timestamp list',
    'video sections',
  ],
  related: [
    'social/caption-formatter',
    'social/social-character-counter',
    'social/youtube-thumbnail-image',
    'social/headline-analyzer',
    'social/line-break-formatter',
  ],
  howItWorks: [
    'Each line is searched for a time at its start or its end, such as 0:00, 4:05 or 1:02:30, in brackets or not; the rest of the line is the title.',
    'Bullets, dashes and bars around the title are tidied away, and lines with no time are left out and counted.',
    'Chapters are sorted by time unless you switch sorting off, and a first chapter at 0:00 is added when your list starts later.',
    'The result is checked for the first chapter at 0:00, at least three chapters, a minimum length for each, repeated times and times past the end of the video.',
  ],
  faq: [
    {
      q: 'Why are my chapters not showing on YouTube?',
      a: 'YouTube shows chapters only when the first timestamp in the description is 0:00, there are at least three, and each lasts at least ten seconds. Chapters can also be switched off in the video’s settings, and some videos (made for kids, for example) do not get them. This tool checks the first three rules for you.',
    },
    {
      q: 'Which time style should I use?',
      a: 'YouTube reads 0:00, 00:00 and 0:00:00 alike. The short style is what most channels use; “Same width” writes hours on every line once the video is longer than an hour, so the list lines up.',
    },
    {
      q: 'Does the separator between time and title matter?',
      a: 'No. YouTube finds the time and uses the rest of the line as the title, so a space, a hyphen, a dash or a bar all work. Pick the one that reads best in your description.',
    },
    {
      q: 'Is there a limit to how much I can paste?',
      a: 'The tool takes up to 256 KB of text and up to 1,000 chapters, far more than any description holds. Everything runs in your browser; nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Format video chapters',
    intent: 'edit',
    relevance: 10,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 256 * 1024 },
});
