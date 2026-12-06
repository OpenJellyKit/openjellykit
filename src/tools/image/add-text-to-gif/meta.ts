import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-text-to-gif',
  category: 'image',
  title: 'Add Text to Animated GIF',
  description:
    'Put a caption or moving text on an animated GIF, on every frame or a range, in your choice of font, size, color and outline, with its timing kept.',
  intro:
    'Open a GIF, type your words and pick any frame to see exactly where the text will sit on it before anything is saved. Choose a font from the ones your device already has, a size, a color and an outline so it reads on a busy picture, then place it at one of nine positions and nudge it from there.\n\nThe text can stay still or move: scroll across, slide in from the left or from below, fade in, or blink. Put it on every frame or only on a range. The new GIF has the same frames, the same delay on each and the same loop count; its colors are chosen again to fit the text in, so its size will change.',
  keywords: [
    'gif caption',
    'write on gif',
    'gif text animation',
    'scrolling text gif',
    'meme gif',
    'subtitle gif',
    'gif overlay',
    'label animation',
    'reaction gif',
  ],
  related: [
    'image/add-text-to-image',
    'media/gif-frame-extractor',
    'image/gif-speed-changer',
    'image/compress-gif',
    'image/gif-resizer-optimizer',
    'media/video-to-gif',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The GIF is read in your browser, and each frame is built the way a viewer shows it: drawn over what came before, then cleared or restored as the file asks.',
    'Your text is drawn once with the browser’s own text drawing, so emoji, Chinese or Japanese characters, right-to-left scripts and accents come out as your system draws them.',
    'For every frame the tool works out where the text goes and how solid it is from that frame’s place in the range, then lays it over the picture. Nothing is drawn outside the range.',
    'The frames are written to a new GIF in the background with up to 256 colors, by default one set for all frames so still areas do not flicker. Each frame keeps its delay and the loop count is copied.',
  ],
  faq: [
    {
      q: 'Does the GIF keep its speed and looping?',
      a: 'Yes. Every frame keeps its own delay and the GIF loops as many times as before. One exception: a delay under 20 ms, which browsers already show as 100 ms, is saved as 100 ms, so the GIF plays as you saw it. The result says when that happened.',
    },
    {
      q: 'What happens to see-through parts of my GIF?',
      a: 'They are filled with a color you choose, white unless you change it. The new GIF has no transparent pixels, so on a dark page the filled areas will show. The result tells you when your file had any.',
    },
    {
      q: 'Will the colors or the file size change?',
      a: 'The size will change, usually up a little. Every frame is given a new set of at most 256 colors so the text fits in, which can shift a color slightly. Steady colors keep one set for all frames so nothing flickers; Per frame suits GIFs with many different scenes. The sizes before and after are shown.',
    },
    {
      q: 'How large a GIF can I use?',
      a: 'Files up to 50 MB with up to 1,000 frames and 30 million pixels across all frames together, for example 300 frames of 400 × 250. Every frame is held in memory while the new file is written, so a larger one is refused with a message before work starts.',
    },
    {
      q: 'Which fonts and motions are there?',
      a: 'Five font families from your own device: sans serif, serif, monospace, condensed bold and handwriting, so letters vary a little between systems. The text can stay still, scroll either way, slide in from the left or from below, fade in, or blink half a second on and half off.',
    },
    {
      q: 'Is my GIF uploaded anywhere?',
      a: 'No. It is read, edited and saved in this browser tab, and neither the GIF nor your text is kept or put in the page address.',
    },
  ],
  accepts: {
    kinds: ['image/gif'],
    maxFiles: 1,
    action: 'Add text',
    intent: 'edit',
    relevance: 55,
    boostWhen: ['animated'],
  },
  produces: { kinds: ['image/gif'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, warnBytes: 15 * 1024 * 1024 },
});
