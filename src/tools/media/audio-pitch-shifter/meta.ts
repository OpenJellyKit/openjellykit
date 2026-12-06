import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-pitch-shifter',
  category: 'media',
  title: 'Audio Pitch Shifter',
  description:
    'Raise or lower the pitch of audio by semitones and cents, up to an octave either way, without changing its length.',
  intro:
    'Move a song into a key that suits your voice, tune a backing track to an instrument that sits a little sharp or flat, or lower a voice recording. Choose the semitones, fine-tune with cents, and download the result as WAV.\n\nThe length stays exactly the same, so the result still lines up with video or other tracks. Shifts of a few semitones sound natural on most material; at a full octave voices take on a slightly artificial, hollow character, because their formants move along with the pitch.',
  keywords: [
    'change key',
    'transpose audio',
    'semitone',
    'cents',
    'tune up',
    'tune down',
    'karaoke key',
    'lower voice',
    'detune',
  ],
  related: [
    'media/audio-tempo-changer',
    'media/audio-speed-changer',
    'media/tone-generator',
    'media/audio-trimmer',
    'media/normalize-audio',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'In a background worker the audio is first time-stretched by the pitch ratio, keeping its pitch (WSOLA: overlapping 40 ms pieces aligned on their waveforms). Two semitones up is a ratio of about 1.12.',
    'The stretched audio is then read back faster or slower by the same ratio with a band-limited resampler, which moves every pitch and brings the length back to exactly where it started.',
    'The result is written as WAV at the original sample rate.',
  ],
  faq: [
    {
      q: 'How many semitones is a key change?',
      a: 'Each semitone is one step on a piano keyboard, white or black. From C to D is 2, from C to G is 7 up or 5 down. 100 cents make a semitone, so +50 cents lands exactly between two notes.',
    },
    {
      q: 'Why does a big shift sound unnatural?',
      a: 'The tool moves everything in the sound, including the resonances of a voice that tell us its size. Shifted an octave up, a voice sounds smaller as well as higher. Within about three semitones this is hard to notice.',
    },
    {
      q: 'Does the length change at all?',
      a: 'No. The output has exactly as many samples as the input at the same sample rate.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The audio is processed in memory, so it can be up to about 11 minutes of 48 kHz stereo when shifting up a full octave, and longer for smaller upward shifts (about 23 minutes when shifting down). Files up to 512 MB are taken. Nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Change pitch',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
