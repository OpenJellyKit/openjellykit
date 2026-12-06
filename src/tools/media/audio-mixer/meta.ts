import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-mixer',
  category: 'media',
  title: 'Multitrack Audio Mixer',
  description:
    'Layer several audio files on one timeline, set where each starts, its volume and its fades, and mix them down to a single WAV file.',
  intro:
    'Lay a voice over a music bed, add a sound effect at the right moment, or stack the parts of a recording made separately. Each track gets its own start time, volume, fade-in and fade-out, with mute and solo to hear tracks on their own. Unlike joining files one after another, here they play at the same time.\n\nYou can listen to the mix before saving it. The result is always a WAV file, and if the tracks together would go past full scale, the whole mix is turned down just enough to fit, and the page says by how much.',
  keywords: [
    'overlay audio',
    'combine tracks',
    'layer sounds',
    'voice over music',
    'mix mp3',
    'background music',
    'multitrack',
    'mixdown',
    'audio layering',
  ],
  related: [
    'media/audio-joiner',
    'media/audio-fade',
    'media/audio-volume',
    'media/normalize-audio',
    'media/audio-trimmer',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each file is decoded by the browser as you add it (an uncompressed WAV is read directly) and held in memory, so the settings can change without decoding again.',
    'In a background worker, tracks at another sample rate are resampled with a band-limited filter, and every start time is rounded once to the nearest sample of the result.',
    'Each heard track gets its fades and volume and is added sample by sample at its start time. A mono track goes equally to both sides of a stereo mix.',
    'If the sum goes past full scale, the whole mix is divided by its peak so the loudest sample sits exactly at full scale, unless you turn that off. The result is written as one WAV file.',
  ],
  faq: [
    {
      q: 'How many tracks, and how long?',
      a: 'Up to 8 tracks. Because every track is held decoded in memory, the tracks together can be up to about 8 minutes of stereo audio at 48 kHz (twice that in mono), and so can the finished mix. Each file can be up to 200 MB.',
    },
    {
      q: 'What happens when the mix is too loud?',
      a: 'Tracks played together add up, and anything past full scale would be cut off. By default the whole mix is lowered by just enough decibels to fit, so nothing is cut off, and the page shows how much. Turn that off and the page counts how many samples go past full scale instead.',
    },
    {
      q: 'How large is the WAV file?',
      a: 'WAV is uncompressed: about 10 MB per minute of 16-bit stereo at 44.1 kHz, half that in mono, and more at 24 or 32 bits. The exact size is shown before you mix. Use a converter afterwards if you need a smaller file.',
    },
    {
      q: 'Can a track start before the mix?',
      a: 'Yes. A negative start time leaves out that many seconds from the beginning of the track, and its fade-in starts from the first moment that is heard. The mix itself always starts at zero and ends where the last heard track ends.',
    },
    {
      q: 'Which files can I add?',
      a: 'Anything your browser can decode, such as MP3, WAV, M4A, FLAC or OGG; which formats work varies a little between browsers. A file that cannot be decoded is named on the page and the other tracks stay. Nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    minFiles: 2,
    maxFiles: 8,
    action: 'Mix together',
    intent: 'edit',
    relevance: 45,
    prefersMany: true,
  },
  produces: { kinds: ['audio/wav'] },
  limits: {
    maxFiles: 8,
    maxInputBytes: 200 * 1024 * 1024,
    maxTotalBytes: 400 * 1024 * 1024,
    warnBytes: 50 * 1024 * 1024,
  },
});
