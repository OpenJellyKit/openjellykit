import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders media/audio-to-wav set to 16-bit samples at 44.1 kHz, the WAV
 * that editing programs, samplers and older hardware take without complaint.
 */
export default defineTool({
  slug: 'mp3-to-wav',
  category: 'media',
  title: 'MP3 to WAV Converter',
  description:
    'Decode MP3 files into 16-bit, 44.1 kHz WAV for audio editors, samplers and devices that only take plain PCM audio. Runs in your browser.',
  intro:
    'Some programs and devices will not open an MP3: a sampler that loads only WAV, an older audio editor, a hardware player, a speech tool that asks for PCM. Drop one or more MP3 files here and each comes back as a standard WAV with 16-bit samples at 44,100 Hz, the format of an audio CD, ready to import.\n\nExpect the WAV to be much larger than the MP3: about 10 MB for every minute of stereo, because nothing in it is compressed. It also sounds the same as the MP3, not better; the conversion only changes how the audio is stored. Your browser decodes the files on this page, and they are never uploaded.',
  keywords: [
    'convert mp3 to wav',
    'mp3 to wave',
    'mp3 to pcm',
    '16-bit wav',
    '44.1 khz wav',
    'cd quality wav',
    'wav for audio editing',
    'mp3 decoder',
  ],
  faq: [
    {
      q: 'Why is the WAV so much bigger than the MP3?',
      a: 'An MP3 is compressed; a WAV stores every sample as it is. At 16-bit and 44.1 kHz, a minute of stereo takes about 10 MB, often ten times the MP3 it came from.',
    },
    {
      q: 'What if my MP3 is not at 44.1 kHz?',
      a: 'It is converted to 44,100 Hz as it is decoded, which is what most editors and CD-style projects expect. To keep its own rate, set Sample rate to Keep the original before converting.',
    },
    {
      q: 'Can I convert several MP3s at once?',
      a: 'Yes. Drop them in together; each becomes its own WAV with the same name, and with more than one you can download them all as a zip.',
    },
    {
      q: 'How long can a song be?',
      a: 'About 25 minutes of stereo at this rate, and files up to 512 MB, because the decoded audio is held in memory while the WAV is written. A longer recording is refused with a message saying so.',
    },
    {
      q: 'Can I get 24-bit or mono instead?',
      a: 'Yes. Bit depth also offers 24-bit and 32-bit float, and Channels can mix the file down to mono or make it stereo. A mono MP3 stays mono unless you change that.',
    },
  ],
  accepts: {
    kinds: ['audio/mpeg'],
    action: 'Convert to WAV',
    intent: 'convert',
    relevance: 65,
    bestFor: ['audio/mpeg'],
  },
  produces: { kinds: ['audio/wav'] },
  preset: { of: 'media/audio-to-wav', values: { bitDepth: '16', sampleRate: '44100' } },
});
