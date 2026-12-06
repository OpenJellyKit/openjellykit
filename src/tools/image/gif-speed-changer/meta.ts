import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gif-speed-changer',
  category: 'image',
  title: 'GIF Speed Changer and Reverser',
  description:
    'Speed up or slow down an animated GIF by rewriting its frame delays, with no loss of quality, or play it reversed or as a ping-pong loop.',
  intro:
    'Make an animated GIF play faster or slower without touching a single pixel. When you keep the frame order, only the delay of each frame is rewritten: colours, transparency, placement and the loop count stay exactly as they were, so the file is as sharp as before. You see the new length, the frame rate and every delay before anything is saved.\n\nYou can also play the animation backwards, or forwards then backwards as a seamless ping-pong loop. Those rebuild every frame as the whole picture a viewer saw, and the page tells you when a delay is too short for browsers to honour. The GIF is read and written on your device.',
  keywords: [
    'speed up gif',
    'slow down gif',
    'reverse gif',
    'boomerang gif',
    'ping pong gif',
    'gif delay',
    'gif frame rate',
    'gif fps',
    'animated gif timing',
    'rewind gif',
  ],
  related: [
    'media/gif-frame-extractor',
    'image/gif-maker',
    'media/video-to-gif',
    'media/images-to-gif',
    'media/video-speed-changer',
    'image/gif-to-png',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The GIF’s blocks are read to find each frame’s delay, stored in hundredths of a second, and the loop count. Delays under 20 ms are counted as the 100 ms browsers really show.',
    'Each delay is divided by the speed and rounded to the nearest hundredth of a second, the only precision the format has. Anything that rounding or a browser’s rules would change is listed before you save.',
    'With the order kept, the new delays are written into the original file and every other byte is copied unchanged. Reversed and ping-pong rebuild each frame as a whole picture, keep its exact colours where it has 256 or fewer, and write a new file with the same loop count.',
  ],
  faq: [
    {
      q: 'Does changing the speed lower the quality?',
      a: 'No. With the play order kept, only the delay numbers change; every frame’s pixels, palette, transparency and disposal are copied byte for byte. Reversing or ping-pong rebuilds the frames, which keeps exact colours for frames of up to 256 colours and reduces busier ones to 256.',
    },
    {
      q: 'Why can’t I make my GIF faster than about 50 frames a second?',
      a: 'GIF delays are whole hundredths of a second, and browsers show any delay under 20 ms for 100 ms. A faster setting would make the GIF slower, so by default delays are held at 20 ms. You can turn that off, and the page warns you how many frames it affects.',
    },
    {
      q: 'Why does the new length differ slightly from what I expected?',
      a: 'Each delay is rounded to the nearest hundredth of a second. At 300%, a 100 ms frame becomes 30 ms, not 33.3 ms. The page lists how many frames were rounded and by how much at most.',
    },
    {
      q: 'Is the loop count kept?',
      a: 'Yes. A GIF that loops forever still does, and one that plays a set number of times plays the same number.',
    },
    {
      q: 'Which GIFs can it change?',
      a: 'Animated GIFs of up to 100 MB and 5,000 frames, each up to 4096 × 4096 pixels. Reversing needs every frame in memory, so very long, large GIFs can only have their speed changed. A GIF with one frame or a damaged one is refused with a message.',
    },
  ],
  accepts: {
    kinds: ['image/gif'],
    maxFiles: 1,
    action: 'Change speed',
    intent: 'edit',
    relevance: 40,
    bestFor: ['image/gif'],
    boostWhen: ['animated'],
    demoteWhen: ['static'],
  },
  produces: { kinds: ['image/gif'] },
  limits: { maxInputBytes: 100 * 1024 * 1024 },
});
