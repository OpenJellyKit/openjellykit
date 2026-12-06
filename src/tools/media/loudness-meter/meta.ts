import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'loudness-meter',
  category: 'media',
  title: 'LUFS Loudness Meter and True Peak Checker',
  description:
    'Measure an audio file’s integrated LUFS, loudness range and true peak to EBU R128, and see how far it sits from common delivery targets.',
  intro:
    'Before you release a master, deliver a podcast episode or hand a mix to a broadcaster, check how loud it really is. Drop an audio file to get its integrated loudness in LUFS, its loudness range in LU, its true peak in dBTP and its loudest momentary and short-term moments, with a curve of the short-term loudness over time.\n\nThe figures are then compared with common delivery targets (music streaming, podcasts, EBU R128 and ATSC A/85 broadcast, and one you set yourself): how much gain would land the file on each, where its peaks would end up, and whether it would need a limiter. The file is decoded and measured on your device and never uploaded.',
  keywords: [
    'lufs meter',
    'ebu r128',
    'loudness checker',
    'integrated loudness',
    'loudness range',
    'lra',
    'dbtp',
    'itu bs.1770',
    'mastering',
    'podcast loudness',
    'broadcast loudness',
    'lkfs',
  ],
  related: [
    'media/normalize-audio',
    'media/audio-inspector',
    'media/audio-volume',
    'media/audio-spectrogram',
    'media/bpm-detector',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the file at its own sample rate. Each channel then passes through the K-weighting filter of ITU-R BS.1770-4 (a high shelf and a high-pass, worked out for that sample rate).',
    'Mean-square energy is summed over 400 ms blocks every 100 ms. The integrated figure ignores blocks under -70 LUFS and then those more than 10 LU under the rest, as BS.1770 and EBU R128 specify.',
    'The loudness range follows EBU Tech 3342: 3-second short-term values, gated at -70 LUFS and 20 LU under their mean, measured from the 10th to the 95th percentile.',
    'True peak is read from the signal oversampled four times (twice from 96 kHz) with a 48-tap interpolating filter, so peaks that fall between samples are found.',
  ],
  faq: [
    {
      q: 'What loudness should I aim for?',
      a: 'It depends on where the audio goes. Music streaming commonly plays tracks near -14 LUFS, podcasts often aim for -16 LUFS, European broadcast asks for -23 LUFS (EBU R128) and US broadcast for -24 LKFS (ATSC A/85). The table shows the gain each would need; set your own target if you have a delivery spec.',
    },
    {
      q: 'Are LUFS and LKFS the same?',
      a: 'Yes. Both name the same K-weighted loudness of ITU-R BS.1770; LKFS is the older name used by ATSC and LUFS the one used by the EBU. One LU is one decibel of difference in loudness.',
    },
    {
      q: 'How accurate is it?',
      a: 'It passes the gating and loudness-range test signals of EBU Tech 3341 and 3342 to within 0.1 LU and 1 LU, which the tests in its source check. True peak is within the -0.4 to +0.2 dB the standard allows. Mono files count once, like any other single channel.',
    },
    {
      q: 'Which files and how long a file can it measure?',
      a: 'Any audio your browser can decode: WAV, MP3, AAC and M4A, FLAC and Ogg almost everywhere. The whole file is decoded into memory, which holds about 23 minutes of stereo at 48 kHz; a longer file is refused with a message.',
    },
    {
      q: 'Does my audio leave my device?',
      a: 'No. Decoding and measuring happen in your browser, and the file is not uploaded or kept.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Measure loudness',
    intent: 'inspect',
    relevance: 25,
  },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
