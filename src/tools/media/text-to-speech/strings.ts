import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/text-to-speech', {
  textTitle: 'Text',
  textLabel: 'Text to read aloud',
  placeholder: 'Type or paste the text you want to hear.',
  sampleButton: 'Use a sample',
  clear: 'Clear',
  sample:
    'The ferry leaves the north pier at a quarter past seven. Passengers with bicycles board first, from the lower ramp. On windy days the crossing takes about forty minutes, so bring a warm layer!\n\nTickets bought on board cost a little more. Did you know that the cafe on the upper deck serves breakfast until nine?',
  voiceTitle: 'Voice',
  voice: 'Voice',
  voiceOption: (name: string, lang: string) => `${name} (${lang})`,
  voiceOnline: (name: string, lang: string) => `${name} (${lang}, online)`,
  rate: 'Speed',
  pitch: 'Pitch',
  volume: 'Volume',
  online: 'Also offer online voices',
  onlineHelp:
    'Some browsers add voices that send the text to a speech service on the internet. They are hidden unless you turn this on.',
  speak: 'Read aloud',
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop',
  previous: 'Previous sentence',
  next: 'Next sentence',
  readingTitle: 'Reading',
  readingLabel: 'The text, with the sentence being read marked',
  emptyTitle: 'Nothing to read yet',
  emptyText: 'Type or paste some text, or use the sample, then choose Read aloud.',
  sentences: (count: number) => `${pluralize(count, 'sentence')} to read.`,
  progress: (current: number, total: number) => `Reading sentence ${current} of ${total}.`,
  paused: (current: number, total: number) => `Paused at sentence ${current} of ${total}.`,
  finished: 'Finished reading.',
  stopped: 'Stopped.',
  loadingVoices: 'Looking for voices on this device…',
  unsupported:
    'This browser cannot read text aloud. Open this page in a current version of Chrome, Edge, Firefox or Safari.',
  noVoices:
    'This browser has no voices installed, so it cannot read aloud. Add a voice in the speech or accessibility settings of your system, then reload this page.',
  onlyOnline:
    'This browser offers only online voices, which send the text to a speech service. Turn on the option below to use them anyway.',
  speechFailed: (reason: string) => `The browser stopped reading with an error (${reason}).`,
  speechFailedDetail:
    'Try another voice. On some systems a voice has to finish downloading before it can be used.',
});
