import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-speed-changer',
  category: 'media',
  title: 'Audio Speed Changer',
  description:
    'Speed audio up or slow it down like a tape, from 0.25× to 4×, with the pitch moving along with the speed.',
  intro:
    'Play a track faster for a nightcore edit, slow a sample down for a heavier sound, or hear a recording the way it would sound at a different tape speed. Set the speed and download the result.\n\nThis works like changing the speed of a record player: at 2× the clip lasts half as long and sounds an octave higher, at 0.5× twice as long and an octave lower. It does not keep the pitch steady, so it is not the right tool for listening to a lecture faster. The result is a WAV file, made in your browser.',
  keywords: [
    'speed up audio',
    'slow down audio',
    'nightcore',
    'slowed',
    'playback rate',
    'tape speed',
    'varispeed',
    'pitch and speed',
    'chipmunk voice',
  ],
  related: ['media/reverse-audio', 'media/audio-trimmer', 'media/audio-fade', 'media/audio-to-wav'],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'The samples are read back faster or slower and rebuilt at the same sample rate with a band-limited filter, so speeding up does not add harsh aliasing.',
    'The new audio is written as WAV in a background worker. Its length is the original length divided by the speed.',
  ],
  faq: [
    {
      q: 'Can I change the speed without changing the pitch?',
      a: 'Not with this tool. It changes both together, like a tape. Keeping the pitch while changing the tempo needs time-stretching, which works quite differently.',
    },
    {
      q: 'How much does the pitch change?',
      a: 'Doubling the speed raises it one octave (12 semitones) and halving it lowers it one octave. 1.06× is about one semitone higher.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The result has to fit in about 23 minutes of 48 kHz stereo, because it is held in memory. Slowing down makes it longer, so at 0.25× the input can be at most about a quarter of that. Files up to 512 MB are taken.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Change speed',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
