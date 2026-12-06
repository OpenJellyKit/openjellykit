import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'voice-changer',
  category: 'media',
  title: 'Voice Changer with Deep, Robot and Echo Effects',
  description:
    'Change a recorded or uploaded voice to deep, chipmunk, robot, echo, old radio or big hall, preview a part of it and save the result as a WAV file.',
  intro:
    'Give a voice clip a new character for a video, a game, a podcast intro or a joke. Pick one of six voices, set how strong it is, listen to a 15-second preview, then save the whole recording as WAV. You can open an audio file or record straight into the page with your microphone.\n\nThe effects are made by this tool’s own code, not with recorded samples: deep and chipmunk move the pitch by 3 to 9 semitones while keeping the length, robot mixes the voice with a low buzz and a metallic ring, echo repeats it, old radio squeezes it into a narrow band with a little grit, and big hall places it in a large room. A changed voice is still easy to recognise, so treat it as an effect, not a disguise.',
  keywords: [
    'voice effects',
    'chipmunk voice',
    'robot voice',
    'deep voice',
    'radio voice',
    'funny voice',
    'voice filter',
    'change my voice',
    'voice modulator',
  ],
  related: [
    'media/voice-recorder',
    'media/audio-pitch-shifter',
    'media/slowed-reverb-maker',
    'media/8d-audio-converter',
    'media/audio-trimmer',
    'media/normalize-audio',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file (or your recording) into samples; an uncompressed WAV is read directly. Nothing is uploaded or stored.',
    'Each voice is a short chain of effects run in a background worker: a pitch shift that keeps the length, ring modulation with a sine wave, a feedback echo, band-limiting filters with gentle saturation, or an algorithmic reverb.',
    'A preview renders 15 seconds from the point you choose; Make WAV renders the whole recording. Either can be cancelled.',
    'A limiter at the end keeps the loudest moments 1 dB under full scale without clipping, and the result is written as a 16 or 24-bit WAV at the original sample rate.',
  ],
  faq: [
    {
      q: 'Why WAV and not MP3?',
      a: 'The tool writes uncompressed WAV, which every editor and player opens, because no MP3 encoder runs in this page. WAV is larger: a minute of mono voice at 48 kHz is about 5.5 MB at 16-bit, and the big hall voice makes stereo, which is twice that.',
    },
    {
      q: 'Can I record my voice here?',
      a: 'Yes, where the browser allows the microphone. The recording stays in the tab and becomes the file to change; it stops by itself after 10 minutes. If the browser has no microphone or you refuse it, the page says so and you can still open a file.',
    },
    {
      q: 'Will it make my voice unrecognisable?',
      a: 'No. These are effects for fun and editing. Rhythm, accent and choice of words stay as they were, so people who know a voice will usually still recognise it.',
    },
    {
      q: 'How long can the recording be?',
      a: 'Up to 15 minutes and 300 MB per file. The audio is processed in memory, so very long files are refused before any work starts.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Change the voice',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
