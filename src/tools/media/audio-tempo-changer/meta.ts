import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-tempo-changer',
  category: 'media',
  title: 'Audio Tempo Changer',
  description:
    'Make audio faster or slower, from 0.5× to 2×, while every voice and note keeps its original pitch, and download the result as WAV.',
  intro:
    'Slow a guitar solo down to learn it, speed up a lecture or podcast to get through it sooner, or fit a voice-over into a fixed slot. Set the tempo and download the result as WAV.\n\nUnlike a tape-style speed change, the pitch stays where it was: a song at 0.75× is in the same key, only slower. This is done by time-stretching, which cuts the sound into short overlapping pieces and lays them back down closer together or further apart. Speech and most music come through cleanly; large changes can add a slight echo or flutter, most of all on sharp drum hits.',
  keywords: [
    'time stretch',
    'slow down song',
    'speed up podcast',
    'change bpm',
    'keep pitch',
    'transcribe music',
    'practice speed',
    'wsola',
    'speed without chipmunk',
  ],
  related: [
    'media/audio-pitch-shifter',
    'media/audio-speed-changer',
    'media/audio-trimmer',
    'media/remove-silence',
    'media/metronome',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'In a background worker the audio is cut into overlapping 40 ms pieces. Each piece is taken from where the new tempo puts it, nudged by up to 10 ms to the spot whose waveform lines up best with the piece before, then faded into it (WSOLA time-stretching).',
    'All channels are cut at the same places, so the stereo image holds. The result is written as WAV at the original sample rate; its length is the original length divided by the tempo.',
  ],
  faq: [
    {
      q: 'How is this different from the speed changer?',
      a: 'The speed changer works like a tape: faster also means higher. This tool changes only the tempo and keeps the pitch. To change the pitch and keep the tempo, use the pitch shifter.',
    },
    {
      q: 'Will it sound exactly like the original?',
      a: 'Close, not identical. Time-stretching repeats or drops tiny slices of sound, so between about 0.8× and 1.25× it is hard to hear, while at 0.5× or 2× sharp attacks such as drums can smear or double slightly.',
    },
    {
      q: 'Can I set a target BPM?',
      a: 'Divide the BPM you want by the song’s BPM and enter that as the tempo: from 120 BPM to 100 BPM is 100 ÷ 120 = 0.83×.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The result has to fit in about 23 minutes of 48 kHz stereo, because it is held in memory. At 0.5× the input can be at most about half of that. Files up to 512 MB are taken. Nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Change tempo',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
