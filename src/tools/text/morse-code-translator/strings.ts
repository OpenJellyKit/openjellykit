import { formatDuration, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/morse-code-translator', {
  direction: 'Direction',
  toMorse: 'Text to Morse',
  toText: 'Morse to text',
  letterCase: 'Letters',
  upper: 'Capitals',
  lower: 'Lower case',
  speed: 'Speed',
  wpm: 'WPM',
  pitch: 'Pitch',
  hertz: 'Hz',
  inputLabel: 'Input',
  outputLabel: 'Translation',
  placeholder: 'Type text to turn into Morse, or switch Direction and paste dots and dashes…',
  sample: 'SOS\nMeet me at the station at 9:30, bring the map.',
  skipped: (chars: string, count: number) =>
    `${pluralize(count, 'character')} with no Morse code ${count === 1 ? 'was' : 'were'} left out: ${chars}`,
  unknownCodes: (codes: string, count: number) =>
    `${pluralize(count, 'code')} not recognised, shown as �: ${codes}`,
  notMorse: (found: string) =>
    `This does not look like Morse code: it contains “${found}”. Use dots and dashes, a space between letters and a slash between words, or switch Direction to Text to Morse.`,
  listen: 'Listen',
  play: 'Play',
  stop: 'Stop',
  playing: 'Playing…',
  finished: 'Finished playing.',
  silent: 'No sound: this device is not giving the browser an audio output.',
  silentEnded: 'Ended without sound: this device is not giving the browser an audio output.',
  stopped: 'Stopped.',
  nothingToPlay: 'Enter some text or Morse code to hear it.',
  length: (seconds: number, wpm: number) =>
    `About ${formatDuration(Math.max(1, Math.round(seconds)))} at ${formatNumber(wpm, 0)} words per minute.`,
  tooLongToPlay: (max: number) =>
    `That is too long to play in one go. Playback takes up to ${formatNumber(max, 0)} dots and dashes; play a shorter part.`,
  noAudio:
    'This browser cannot play generated sound (the Web Audio API is missing). The translation still works; try a current version of Chrome, Firefox or Safari to listen.',
  audioFailed:
    'The browser would not start the sound. Check that the tab is not muted and try again.',
});
