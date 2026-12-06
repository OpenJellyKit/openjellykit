import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'tap-tempo',
  category: 'media',
  title: 'Tap Tempo BPM Counter',
  description:
    'Tap a button or a key along with any song or beat and see its tempo in beats per minute, averaged over your latest taps.',
  intro:
    'Tap along with a song, a drummer or a click you can hear, and the tempo appears after the second tap: beats per minute to one decimal and rounded, the gap between taps in milliseconds, how many taps were counted and how even they were.\n\nThe figure is the mean gap between your latest taps (eight unless you choose another number from 2 to 32), so one early or late tap moves it only a little. Stop for longer than the pause you set and the next tap starts a fresh count. Tap with the mouse, a finger, Space or Enter on the button, or the T key anywhere on the page.',
  keywords: [
    'bpm tapper',
    'tap bpm',
    'beats per minute',
    'find song tempo',
    'tempo finder',
    'bpm counter',
    'tap along',
    'dj tempo',
  ],
  related: [
    'media/metronome',
    'media/bpm-detector',
    'media/audio-tempo-changer',
    'media/tone-generator',
  ],
  howItWorks: [
    'Each tap is timed with the browser’s high-resolution clock, which counts from when the page opened and is not moved when the computer’s clock is set.',
    'The tempo is 60,000 divided by the mean gap, in milliseconds, between your latest taps: taps exactly 500 ms apart give 120.0 beats per minute.',
    'Steadiness is the standard deviation of those gaps. Within 3 % of the gap is shown as steady, up to 8 % as fairly steady, and anything wider as uneven.',
    'A key held down repeats, but only the first press counts. Two taps less than 40 ms apart count as one, which catches a bouncing switch.',
  ],
  faq: [
    {
      q: 'How many taps do I need?',
      a: 'Two taps give a first figure. It settles as you keep going: after eight or so steady taps the tempo is usually within a beat or two of the true one.',
    },
    {
      q: 'Why did the count start again?',
      a: 'You paused for longer than the “start again” setting, two seconds unless you changed it. The next tap then begins a new count, so a new song does not mix with the last.',
    },
    {
      q: 'Can I use the keyboard?',
      a: 'Yes. Press T anywhere on the page, unless you are typing in a box, or focus the Tap button and use Space or Enter. Holding a key down counts as one tap.',
    },
    {
      q: 'Does it listen to the music?',
      a: 'No. It only times your taps; nothing is recorded and nothing leaves your device. To read the tempo of an audio file, use a tool that analyses the file.',
    },
  ],
});
