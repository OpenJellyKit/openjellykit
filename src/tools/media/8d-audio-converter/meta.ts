import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: '8d-audio-converter',
  category: 'media',
  title: '8D Audio Converter for Headphones',
  description:
    'Turn a song into 8D audio that circles around your head on headphones, with turn speed, direction and room controls, a preview and a WAV file.',
  intro:
    'Make a song travel around your head: choose how many seconds one turn takes, which way it goes and how much room surrounds it, listen to a 15-second preview on headphones, then save the whole song as WAV.\n\nTo be plain about what it is: 8D audio is stereo panning with reverb, made for headphones. It is not surround sound and adds no channels. The tool moves the sound with equal-power panning, a fraction of a millisecond of delay at the far ear, and a slightly duller, quieter sound when it passes behind you, then adds an algorithmic reverb. These are simple cues chosen by ear, not a measured model of a head, and on loudspeakers the effect is mostly a slow swing from side to side.',
  keywords: [
    '8d music',
    'rotating audio',
    'moving sound',
    'sound around head',
    'auto pan',
    'circle sound',
    'stereo panning',
    'headphone effect',
  ],
  related: [
    'media/slowed-reverb-maker',
    'media/stereo-mono-converter',
    'media/binaural-beats',
    'media/voice-changer',
    'media/audio-speed-changer',
    'media/audio-trimmer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the song into samples; an uncompressed WAV is read directly. Nothing is uploaded.',
    'In a background worker the channels are mixed into one source that moves around you: front, right, behind, left for clockwise. Equal-power panning keeps the loudness steady all the way round.',
    'The ear further from the sound hears it up to 0.65 ms later, and from behind the sound is partly low-passed and lowered by about 2.5 dB, which helps tell behind from in front on headphones.',
    'A reverb from a network of delay lines adds the room, a limiter keeps the loudest moments 1 dB under full scale, and the result is written as a 16 or 24-bit stereo WAV.',
  ],
  faq: [
    {
      q: 'Is this surround sound?',
      a: 'No. The result is an ordinary stereo file: panning plus reverb, tuned for headphones. It does not add channels or use a measured model of a head, and on speakers it mostly moves from side to side.',
    },
    {
      q: 'What happens to the stereo of the original?',
      a: 'Left and right are mixed into one source so the whole song can move as one. Parts that were wide in the original are moved together with everything else.',
    },
    {
      q: 'How big is the WAV file?',
      a: 'About 10 MB per minute for 16-bit stereo at 44.1 kHz, so a 3½-minute song comes to about 35 MB; the size is shown before you save. The page writes WAV because no MP3 encoder runs in it.',
    },
    {
      q: 'How long can the song be?',
      a: 'Up to 15 minutes and 300 MB per file. The work is done in memory in the browser, and nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Make 8D audio',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
