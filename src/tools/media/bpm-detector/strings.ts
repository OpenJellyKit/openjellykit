import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/bpm-detector', {
  range: 'Tempo range',
  rangeHelp:
    'Half and double time are the same pulse counted differently; the range decides which is reported.',
  range60: '60 to 120 BPM',
  range80: '80 to 160 BPM',
  range100: '100 to 200 BPM',
  range120: '120 to 240 BPM',
  dropTitle: 'Drop a song to find its tempo',
  changeFile: 'Analyse another file',
  dropHint:
    'MP3, WAV, AAC, FLAC, Ogg and whatever else your browser can decode. Nothing is uploaded.',
  decoding: 'Decoding the audio…',
  analysing: 'Listening for the beat…',
  emptyTitle: 'No song yet',
  emptyText: 'Choose a file to estimate its tempo in beats per minute, then tap along to check it.',
  trySample: 'Try a sample file',
  sampleName: 'sample-groove-124-bpm.wav',
  results: 'Tempo',
  player: 'Listen and tap',
  playSong: 'Play',
  pause: 'Pause',
  restart: 'Back to start',
  cannotPlay:
    'This browser cannot play this file, though it could read it for the analysis. Tap along with another player instead.',
  tap: 'Tap',
  tapLabel: 'Tap in time with the beat',
  tapHelp:
    'Play the song and tap the button (or press Enter or Space on it) on each beat. The tempo follows your last sixteen taps; pause for a few seconds to start again.',
  tapIdle: 'No taps yet.',
  tapOne: 'Keep tapping…',
  tapped: (bpm: string) => `You tapped ${bpm} BPM.`,
  tapAgrees: (bpm: string) => `You tapped ${bpm} BPM, which agrees with the estimate.`,
  tapHalf: (bpm: string) =>
    `You tapped ${bpm} BPM: half the estimate. You are counting every other beat; both describe the same song.`,
  tapDouble: (bpm: string) =>
    `You tapped ${bpm} BPM: double the estimate. You are counting the off-beats too; both describe the same song.`,
  tapDiffers: (bpm: string) =>
    `You tapped ${bpm} BPM, which does not match the estimate. Keep tapping steadily, or try another tempo range.`,
  resetTaps: 'Clear taps',
  tempo: 'Tempo',
  bpm: (value: string) => `${value} BPM`,
  bpmRange: (min: number, max: number) => `${min} to ${max} BPM`,
  exact: (value: string) => `${value} to one decimal`,
  halfTime: 'Half time',
  doubleTime: 'Double time',
  clarity: 'Beat clarity',
  clarityStrong: 'Strong',
  clarityModerate: 'Moderate',
  clarityWeak: 'Weak',
  clarityHint: 'How far this tempo stands out from the others in the range.',
  weakNote:
    'The beat is not clear in this recording, so the estimate may be wrong. Tap along to check it, or try another range.',
  othersTitle: 'Other tempos that also fit',
  otherRow: (strength: string) => `${strength} as strong`,
  detailsTitle: 'Analysis',
  analysed: 'Audio analysed',
  searched: 'Range searched',
  firstMinutes: (minutes: number, total: string) =>
    `Only the first ${minutes} minutes of this ${total} file were analysed.`,
  summary: (bpm: string) => `About ${bpm} BPM.`,
  noBeat:
    'No repeating beat was found in this audio. It may be silent, too quiet, or have no steady rhythm.',
  tooShort: (seconds: number) =>
    `This audio is too short to find a tempo. It needs at least ${seconds} seconds.`,
  noTempoYet: 'Analyse a file to compare your taps with the estimate.',
});
