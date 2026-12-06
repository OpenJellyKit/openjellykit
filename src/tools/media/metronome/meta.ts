import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'metronome',
  category: 'media',
  title: 'Online Metronome',
  description:
    'A steady click from 30 to 260 BPM in any common time signature, with an accented first beat, tap tempo and a WAV click track to download.',
  intro:
    'Set the tempo, choose a time signature and press Start. Beat one of every bar can sound higher and louder so you never lose your place, and the row of numbered beats shows where you are in the bar. Do not know the tempo of a song? Tap along with it and the metronome picks it up.\n\nThe clicks are timed by the browser’s audio clock rather than by a page timer, so they stay steady when the page is busy, and a change of tempo takes effect on the next beat without a stumble. You can also save a click track of up to 10 minutes as a WAV file, with every click placed on its exact sample, to load into a recording program or play during a rehearsal.',
  keywords: [
    'click track',
    'bpm',
    'tempo',
    'tap tempo',
    'beat keeper',
    'practice',
    'drum click',
    'time signature',
    'beats per minute',
    'rhythm trainer',
  ],
  related: [
    'media/bpm-detector',
    'media/drum-machine',
    'media/guitar-tuner',
    'media/tone-generator',
    'media/noise-generator',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Every beat’s time is worked out from the start by multiplication, not by adding an interval over and over, so the pulse does not drift however long it runs.',
    'A short scheduler books each click on the audio clock a fraction of a second before it is due; the sound hardware then plays it on time even if the page is briefly busy.',
    'Tap tempo averages the gaps between your last eight taps and rounds to a whole BPM. A pause of more than two seconds starts a new count.',
    'For a WAV click track, beat n starts at sample round(n × 60 × sample rate ÷ BPM), and the file ends exactly at the end of its last bar, so it loops cleanly.',
  ],
  faq: [
    {
      q: 'What does BPM count in 6/8 or 7/8?',
      a: 'The note at the bottom of the signature: quarter notes in 4/4, eighth notes in 6/8, 7/8 and 12/8. So 6/8 at 180 BPM clicks 180 eighth notes a minute, which is 60 dotted-quarter beats.',
    },
    {
      q: 'Will it keep time in a background tab?',
      a: 'Yes. Browsers wake a hidden tab’s timers only about once a second, so the metronome books clicks further ahead there. A tempo change made while the tab is hidden can take up to a second and a half to be heard.',
    },
    {
      q: 'Why can I hear a delay between the click and the beat display?',
      a: 'Bluetooth headphones and some sound systems add a delay of their own. The clicks are still evenly spaced; only their arrival in your ears is late.',
    },
    {
      q: 'How long can the click track be?',
      a: 'Up to 10 minutes and up to 999 bars, as a mono 16-bit WAV at 44.1 or 48 kHz. Ten minutes at 48 kHz is about 58 MB.',
    },
  ],
  produces: { kinds: ['audio/wav'] },
});
