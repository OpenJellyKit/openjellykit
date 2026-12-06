import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'binaural-beats',
  category: 'media',
  title: 'Binaural Beats Generator',
  description:
    'Play a slightly different tone in each ear to make a binaural beat of the rate you choose, with optional background noise.',
  intro:
    'Choose a base tone and a beat rate: the left ear gets the base tone lowered by half the beat and the right ear gets it raised by half. Your brain hears the difference as a slow pulse that is not in either sound on its own. Headphones are essential, since each ear must hear only its own tone.\n\nAdd white, pink or brown noise underneath if you find a bare tone tiring, then listen here or save up to ten minutes as a stereo WAV. This tool makes the sound only; it makes no claim about what a beat does to sleep, focus or mood.',
  keywords: [
    'binaural',
    'brainwave',
    'alpha waves',
    'theta waves',
    'focus sound',
    'meditation tone',
    'beat frequency',
    'headphones',
  ],
  faq: [
    {
      q: 'Why do I need headphones?',
      a: 'The beat is made inside your head from two tones that each ear hears separately. Through speakers both tones reach both ears and mix in the air, so you hear an ordinary wobbling tone instead.',
    },
    {
      q: 'What beat rate should I choose?',
      a: 'Rates from about 1 to 30 Hz are the ones usually discussed, often grouped as delta (under 4), theta (4 to 8), alpha (8 to 13) and beta (above 13). The tool offers 0.5 to 40 Hz. Evidence for effects on the mind is mixed, so choose what you find pleasant.',
    },
    {
      q: 'Which base tone works best?',
      a: 'The beat is easiest to hear on a low base tone, roughly 100 to 500 Hz. Above about 1,000 Hz the brain stops combining the two tones.',
    },
    {
      q: 'Can I make a session longer than ten minutes?',
      a: 'Each file holds up to ten minutes. Set your media player to repeat it: the sound starts and ends with a short fade, so the repeat is smooth.',
    },
  ],
  preset: {
    of: 'media/tone-generator',
    values: { mode: 'binaural', duration: 300, noise: 'pink', volume: -24 },
  },
});
