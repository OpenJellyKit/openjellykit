import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'reading-time-calculator',
  category: 'text',
  title: 'Reading Time Calculator',
  description:
    'Estimate how long a text takes to read silently and to say aloud, at reading and speaking speeds you choose.',
  intro:
    'Paste an article, a script or a speech to see how long it takes to get through. Silent reading time helps with the "5 min read" line on a blog post; speaking time tells you whether a talk, a toast or a video script fits its slot.\n\nBoth speeds can be changed. Start from 230 words a minute for reading and 140 for speaking, then adjust for your audience: slower for technical material or a nervous speaker, faster for light reading.',
  keywords: [
    'read time',
    'how long to read',
    'speech length',
    'speaking time',
    'words per minute',
    'presentation timer',
    'script length',
    'minute read',
  ],
  faq: [
    {
      q: 'Where do the default speeds come from?',
      a: 'Studies of adult readers put silent reading of ordinary prose at roughly 200 to 300 words a minute, and presenters typically speak at 120 to 160. The defaults sit in the middle of those ranges.',
    },
    {
      q: 'Does it allow for pauses, slides or images?',
      a: 'No. It divides the word count by the speed you set. Add time yourself for slides, demonstrations, applause or pictures a reader stops to look at.',
    },
    {
      q: 'Which speeds can I enter?',
      a: 'Reading speed from 50 to 1,000 words a minute and speaking speed from 50 to 400. A value outside that range is brought back inside it.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Estimate reading time',
    intent: 'inspect',
    relevance: 20,
    text: ['prose'],
  },
  preset: { of: 'text/text-analyzer', values: { report: 'reading' } },
});
