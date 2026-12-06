import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'guitar-tuner',
  category: 'media',
  title: 'Guitar, Bass and Ukulele Tuner',
  description:
    'Tune a guitar, bass or ukulele with your microphone: see the note, its frequency and how many cents flat or sharp it is, with common tunings.',
  intro:
    'Choose a tuning, start the tuner and play one string at a time. It shows the note it hears, the frequency in hertz and how far it is from the target in cents, and says in words whether to tune up or down. In a tuning, the string nearest the sound is marked, so you can see which peg to turn; chromatic mode tunes to whatever note is closest.\n\nTunings include standard, half step down, drop D, DADGAD and open G for guitar, standard and drop D for four-string bass, and standard and low G for ukulele. The reference A can be moved from 440 Hz for bands that tune higher or lower. The sound is analysed in the browser and never recorded or sent anywhere.',
  keywords: [
    'online tuner',
    'chromatic tuner',
    'bass tuner',
    'ukulele tuner',
    'tune guitar with microphone',
    'drop d tuning',
    'dadgad',
    'open g tuning',
    'pitch detector',
    'cents',
    'a4 440',
    'string tuner',
  ],
  related: [
    'media/tone-generator',
    'media/metronome',
    'media/virtual-piano',
    'media/sound-level-meter',
    'media/mic-camera-test',
    'media/audio-spectrogram',
  ],
  howItWorks: [
    'The microphone is opened with the browser’s noise suppression, echo cancellation and automatic gain turned off, because noise suppression treats a held note as noise and fades it out.',
    'About thirty times a second the tuner finds the fundamental of the latest fifth of a second of sound by the YIN method, which measures how closely the sound repeats at each possible period. Reading the period, not the loudest frequency, stops a string with a strong second harmonic reading an octave high.',
    'Readings are steadied before they are shown: small wobbles are smoothed out but a turning peg is followed, a different note appears only once several readings agree, and the last reading stays for a moment after the string fades.',
    'Cents are hundredths of a semitone in equal temperament, measured from the target string (or, in chromatic mode, the nearest note) at your reference A. Within 3 cents counts as in tune.',
  ],
  faq: [
    {
      q: 'The tuner shows nothing. What should I check?',
      a: 'Allow the microphone when the browser asks, then pluck a single string close to it and let it ring. Very quiet sound is treated as silence, and two strings at once, or speech, give no clear note. If you have several microphones, choose the right one in the list that appears.',
    },
    {
      q: 'How accurate is it?',
      a: 'On a clean, sustained note the reading is steady to about a cent, which is finer than most ears can hear. Real strings are slightly sharper in their upper harmonics, and the first moment of a pluck is a little sharp too, so read the tuner after the attack, while the note rings.',
    },
    {
      q: 'Why tune to an A other than 440 Hz?',
      a: 'Some orchestras tune to 442 Hz, some early-music groups to 415 Hz, and some recordings sit between standards. Set the reference to match and every target in the tuning moves with it.',
    },
    {
      q: 'Is the sound recorded?',
      a: 'No. Each moment of sound is analysed in this tab and thrown away. Nothing is recorded, uploaded or stored, and the microphone is released as soon as you press Stop or leave the page.',
    },
    {
      q: 'Does it work on a phone?',
      a: 'Yes, in current Safari on iPhone and iPad and in Chrome on Android. Keep the page in front while tuning: if the phone locks or you switch apps, the browser may pause the microphone.',
    },
  ],
});
