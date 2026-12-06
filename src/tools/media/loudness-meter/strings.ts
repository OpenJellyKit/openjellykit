import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/loudness-meter', {
  customTarget: 'Your target loudness',
  customCeiling: 'Your true-peak ceiling',
  customTolerance: 'Your tolerance',
  lufs: 'LUFS',
  dbtp: 'dBTP',
  lu: 'LU',
  targetsTitle: 'Custom target',
  dropTitle: 'Drop an audio file to measure',
  changeFile: 'Measure another file',
  dropHint:
    'WAV, MP3, AAC, FLAC, Ogg and whatever else your browser can decode. Nothing is uploaded.',
  reading: 'Decoding the audio…',
  measuring: 'Measuring loudness…',
  emptyTitle: 'No audio yet',
  emptyText:
    'Choose a file to see its integrated loudness, loudness range and true peak, checked against common delivery targets.',
  trySample: 'Try a sample file',
  sampleName: 'sample-tone-bursts.wav',
  results: 'Loudness',
  curveTitle: 'Short-term loudness over time',
  curveAlt: (name: string, top: string, bottom: string) =>
    `Short-term loudness of ${name}, plotted from ${bottom} to ${top} LUFS, with the integrated level as a dashed line.`,
  curveTooShort: 'The file is shorter than 3 seconds, so there is no short-term curve to draw.',
  integrated: 'Integrated loudness',
  range: 'Loudness range',
  truePeak: 'True peak',
  maxShortTerm: 'Max short-term',
  maxMomentary: 'Max momentary',
  samplePeak: 'Sample peak',
  duration: 'Duration',
  sampleRate: 'Sample rate',
  channels: 'Channels',
  detailsTitle: 'Details',
  lufsValue: (value: string) => `${value} LUFS`,
  luValue: (value: string) => `${value} LU`,
  dbtpValue: (value: string) => `${value} dBTP`,
  dbfsValue: (value: string) => `${value} dBFS`,
  hertz: (value: string) => `${value} Hz`,
  silent: 'Silent',
  none: '–',
  oversampled: (factor: number) => `Measured at ${factor}× the sample rate.`,
  notOversampled: 'The sample rate is already high enough to show the peaks between samples.',
  summary: (integrated: string, range: string, peak: string) =>
    `${integrated} LUFS integrated, ${range} LU range, true peak ${peak} dBTP.`,
  summaryNoRange: (integrated: string, peak: string) =>
    `${integrated} LUFS integrated, true peak ${peak} dBTP.`,
  noLoudness:
    'Nothing in this file is loud enough to pass the -70 LUFS gate, or it is shorter than the 400 ms measuring block, so it has no integrated loudness.',
  monoNote:
    'A mono file is measured as one channel. Some players treat mono as the same signal in both speakers, which reads about 3 LU louder.',
  surroundNote:
    'Six channels are read in the usual order L, R, C, LFE, Ls, Rs: the surrounds are weighted 1.41 and the LFE is left out.',
  targetsSection: 'Delivery targets',
  colTarget: 'Target',
  colGain: 'Gain to reach it',
  colPeakAfter: 'True peak after gain',
  colVerdict: 'Verdict',
  targetStreaming: 'Music streaming (-14 LUFS, -1 dBTP)',
  targetPodcast: 'Podcasts and spoken word (-16 LUFS, -1 dBTP)',
  targetEbu: 'EBU R128 broadcast (-23 LUFS, -1 dBTP)',
  targetAtsc: 'ATSC A/85 broadcast (-24 LKFS, -2 dBTP)',
  targetCustom: (loudness: string, ceiling: string) =>
    `Your target (${loudness} LUFS, ${ceiling} dBTP)`,
  gain: (value: string) => `${value} dB`,
  onTarget: 'Meets the target',
  loudnessOn: 'Loudness on target',
  tooLoud: (by: string) => `${by} LU too loud`,
  tooQuiet: (by: string) => `${by} LU too quiet`,
  peakOver: (by: string) => `true peak ${by} dB over the ceiling`,
  needsLimiting: 'raising it would push the peaks over the ceiling, so it needs a limiter',
  verdictBoth: (loudness: string, peak: string) => `${loudness}; ${peak}`,
  noVerdict: 'No integrated loudness to compare',
  targetsNote:
    'The gain column is the change that would land the file exactly on each target. Many playback services turn loud tracks down to their level automatically; quieter ones are not always turned up.',
});
