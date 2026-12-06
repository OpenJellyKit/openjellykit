import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/read-pdf-aloud', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'One text-based PDF. It is read in this browser and never uploaded.',
  loadingEngine: 'Loading PDF engine',
  readingPage: (page: number, total: number) => `Taking the text from page ${page} of ${total}`,
  cancel: 'Cancel',
  rate: 'Speed',
  rateUnit: '×',
  voice: 'Voice',
  voiceOption: (name: string, lang: string) => `${name} (${lang})`,
  play: 'Play',
  resume: 'Resume',
  pause: 'Pause',
  stop: 'Stop',
  previousSentence: 'Previous sentence',
  nextSentence: 'Next sentence',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  goToPage: 'Go to page',
  go: 'Go',
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  controlsTitle: 'Reading',
  textTitle: (page: number, total: number) => `Page ${page} of ${total}`,
  privacy:
    'Only voices that run on this device are offered. Some browsers also list online voices, which would send the text to a speech service, so those are left out. The browser’s speech cannot be saved to a file, so there is no audio download.',
  checkingVoices: 'Looking for the voices on this device…',
  noSpeech:
    'This browser has no speech synthesis, so it cannot read aloud here. The text of the PDF is below to read.',
  noVoices:
    'This browser reports no speech voices on this device. Adding a voice in your system’s speech or accessibility settings may help. The text of the PDF is below to read.',
  onlyOnline: (count: number) =>
    `This browser offers only online voices (${count}), which would send the text to a speech service. To keep your PDF on this device they are not offered, so nothing can be read aloud here. The text of the PDF is below to read.`,
  noMatch: (language: string) =>
    `No voice on this device speaks this PDF’s language (${language}). The voice chosen may mispronounce it; choose another if one fits better.`,
  statusReading: (page: number, sentence: number, total: number) =>
    `Reading page ${page}, sentence ${sentence} of ${total}.`,
  statusPaused: (page: number, sentence: number, total: number) =>
    `Paused on page ${page}, sentence ${sentence} of ${total}.`,
  statusStopped: (page: number, sentence: number, total: number) =>
    `Stopped on page ${page}, sentence ${sentence} of ${total}.`,
  statusWaiting: 'Waiting for the next pages to be read from the PDF.',
  statusFinished: 'Finished: the whole document has been read.',
  statusReady: 'Ready to read.',
  liveReading: 'Reading aloud.',
  livePaused: 'Paused.',
  liveWaiting: 'Waiting for more pages.',
  problemSilent:
    'The browser did not start speaking. Its speech engine may be busy or missing: choose another voice, or reload the page and try again.',
  problemInterrupted: 'Speech was cut off. Press Play to read the sentence again.',
  problemFailed: (code: string) =>
    `The browser’s speech engine reported an error (${code}). Press Play to try again, or choose another voice.`,
  problemHidden:
    'Speech stopped while the page was in the background. Press Play to carry on from this sentence.',
  problemSkipped: 'The browser did not say when a sentence ended, so reading moved on to the next.',
  pageEmpty:
    'This page has no text. It is probably a scanned image; the OCR tool on this site can add a text layer.',
  pageNotYet: 'This page has not been read from the PDF yet.',
  documentFacts: (name: string, pages: number) => `${name}, ${pluralize(pages, 'page')}`,
  noText: 'This PDF has no text to read aloud.',
  noTextHelp:
    'Its pages are probably scanned images. Run it through the OCR tool on this site to add a text layer, then open the result here.',
  tooManyPages: (max: number) => `This tool takes PDFs of up to ${max} pages.`,
});
