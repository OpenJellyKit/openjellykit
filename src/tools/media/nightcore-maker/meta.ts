import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders media/audio-speed-changer at 1.25×. The host changes speed the
 * way a tape does, so the pitch rises with it: the nightcore sound.
 */
export default defineTool({
  slug: 'nightcore-maker',
  category: 'media',
  title: 'Nightcore Maker: Speed Up a Song',
  description:
    'Give a song the nightcore sound: play it faster so its pitch rises, starting at 1.25×, and save the sped-up track as a WAV file.',
  intro:
    'Nightcore is a song played faster, so that the voice and every instrument climb in pitch along with the tempo, giving that bright, high, energetic sound. Drop in a track and this page speeds it up to 1.25× its original pace, which lifts the pitch by almost four semitones and makes a three-minute song last 2:24. Change the speed to anything from 0.25× to 4× if you want it subtler or more extreme.\n\nThe speeding up works like turning up a record player, not like a tempo stretch: the pitch is meant to move. The result is saved as a WAV file made in your browser, and the song is never uploaded.',
  keywords: [
    'nightcore',
    'nightcore generator',
    'make a song nightcore',
    'sped up song',
    'sped up audio',
    'speed up music',
    'higher pitch song',
    'faster song',
  ],
  faq: [
    {
      q: 'What speed makes the best nightcore?',
      a: 'Most edits sit between about 1.2× and 1.35×. This page starts at 1.25×, which raises the pitch by just under four semitones. Try 1.3× or 1.35× for a more pronounced effect.',
    },
    {
      q: 'Can I speed it up without the pitch going higher?',
      a: 'Not here. Speed and pitch move together on purpose, because the rising pitch is what makes it sound like nightcore. Keeping the original pitch takes time-stretching, which this page does not do.',
    },
    {
      q: 'How much shorter will the song be?',
      a: 'Its length is divided by the speed. At 1.25× a song keeps 80% of its length, so four minutes becomes 3:12.',
    },
    {
      q: 'What file do I get back?',
      a: 'A WAV, 16-bit unless you choose 24-bit or 32-bit float under Save as. It is larger than an MP3 of the same song because it is not compressed. One song at a time, up to 512 MB.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Make nightcore',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['audio/wav'] },
  preset: { of: 'media/audio-speed-changer', values: { speed: 1.25 } },
});
