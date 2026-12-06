import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'reverse-audio',
  category: 'media',
  title: 'Reverse Audio',
  description:
    'Play an audio file backwards: every channel is reversed sample by sample and saved as a WAV file, ready for sound design or a listen.',
  intro:
    'Reversed sound is a staple of music production and sound design: swelling reverse cymbals, ghostly vocals, or simply hearing what a phrase sounds like backwards. Drop in a clip and download it reversed.\n\nThe samples are put in exactly the opposite order and nothing else changes, so reversing the result again gives back the original sound. The file is processed in your browser and saved as WAV.',
  keywords: [
    'backwards audio',
    'play backwards',
    'reverse mp3',
    'reverse song',
    'reverse voice',
    'backmasking',
    'sound effect',
  ],
  related: [
    'media/audio-speed-changer',
    'media/audio-trimmer',
    'media/audio-fade',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'Each channel is copied from its last sample to its first, so left stays left and right stays right.',
    'The reversed audio is written as WAV in a background worker and offered as a download.',
  ],
  faq: [
    {
      q: 'Does reversing change the quality?',
      a: 'No. The samples are only reordered. With 32-bit float output, reversing twice gives back exactly what was decoded; 16 and 24-bit output round each sample once.',
    },
    {
      q: 'Can I reverse just part of a file?',
      a: 'Cut that part out with the audio trimmer first, reverse it here, then join it back in an editor.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Reverse',
    intent: 'edit',
    relevance: 10,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
