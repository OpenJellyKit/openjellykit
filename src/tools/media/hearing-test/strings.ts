import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/hearing-test', {
  level: 'Level',
  levelHelp: 'How loud every tone is. Set it once, comfortably quiet, and leave it there.',
  dbfs: 'dBFS',
  test: 'Test',
  results: 'What you heard',
  play: 'Play tone',
  stop: 'Stop',
  heardButton: 'I hear it',
  notHeardButton: 'I do not hear it',
  startOver: 'Start over',
  answerAfterPlaying: 'Play the tone, then say whether you heard it.',
  escapeHint: 'Escape also stops the tone. Leaving or hiding the page stops it too.',
  volumeWarning:
    'Turn your device’s volume down before the first tone, set it so a middle tone such as 1,000 Hz is comfortably quiet, then leave it alone for the rest of the test.',
  highWarning:
    'High tone. Do not turn the volume up to hear it: a high tone you cannot hear can still be loud, and can be unpleasant for others nearby or harm small speakers.',
  heard: 'Heard',
  notHeard: 'Not heard',
  notTested: 'Not tested yet',
  lowestHeard: 'Lowest heard',
  highestHeard: 'Highest heard',
  answered: 'Tones answered',
  allTones: 'Every tone',
  tone: 'Tone',
  yourAnswer: 'Your answer',
  noAnswers: 'No answers yet. Play the first tone to begin.',
  honestyTitle: 'What this result means',
  honesty:
    'It shows which of these tones you heard through this device, at this volume, in this room. Speakers, headphones and the device’s own sound processing can make a tone quieter, or silent for anyone: small speakers seldom play 20 Hz and many stop before 18,000 Hz. It is not a medical hearing test and says nothing about your health; if you have concerns about your hearing, a hearing professional can test it properly.',
  silent:
    'No sound: this device is not giving the browser an audio output, so this tone cannot be heard. Answer “I do not hear it”, or try another output.',
  noAudio: 'This browser cannot play generated sound: it has no Web Audio.',
  hz: (value: string) => `${value} Hz`,
  position: (index: number, total: number, frequency: string) =>
    `Tone ${index} of ${total}: ${frequency}`,
  playing: (frequency: string) => `Playing ${frequency}.`,
  played: (frequency: string) => `Played ${frequency}. Did you hear it?`,
  ready: (frequency: string) => `Next: ${frequency}. Press Play tone.`,
  recorded: (frequency: string, answer: string) => `${frequency}: ${answer}.`,
  testTone: (frequency: string) => `Test ${frequency}`,
  answeredCount: (answered: number, total: number) => `${answered} of ${total}`,
  summary: (lowest: string, highest: string, answered: number, total: number) =>
    `You heard tones from ${lowest} to ${highest} on this device, at this volume (${answered} of ${total} tones answered).`,
  noneHeard: (answered: number) =>
    `You did not hear any of the ${pluralize(answered, 'tone')} answered so far. Check that sound is on and the right output is chosen.`,
  gaps: (list: string) =>
    `Not heard although tones on both sides were: ${list}. A dip like this is often the speaker or the room; try again with headphones.`,
  leftOut: (rate: string, half: string, list: string) =>
    `This output runs at ${rate} samples a second, so it cannot carry tones at or above ${half}. Left out: ${list}.`,
});
