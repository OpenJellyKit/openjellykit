import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bpm-detector',
  category: 'media',
  title: 'BPM Detector with Tap Tempo',
  description:
    'Find the tempo of a song in beats per minute from its audio, then tap along to check it. Runs in your browser; nothing is uploaded.',
  intro:
    'DJs matching tracks, producers setting a project tempo, dancers and runners picking music all need to know how fast a song is. Drop an audio file and this tool listens for the beat: it reports the tempo in BPM, the half-time and double-time readings, how clear the beat is, and any other tempos that also fit.\n\nBeside the result is a player and a tap pad. Play the song and tap on each beat to check the estimate with your own ears; the tool says whether your taps agree, or count the same pulse at half or double speed. The tap pad also works on its own, with no file at all.',
  keywords: [
    'tempo finder',
    'beats per minute',
    'tap bpm',
    'song tempo',
    'beat counter',
    'tempo detector',
    'dj tempo',
    'music speed',
    'beat detection',
  ],
  related: [
    'media/metronome',
    'media/audio-tempo-changer',
    'media/loudness-meter',
    'media/audio-inspector',
    'media/drum-machine',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the file at 22.05 kHz and mixes it to mono. Short overlapping slices go through a Fourier transform, and the rise in the spectrum from each slice to the next marks where notes and drums begin.',
    'In a background worker, that onset curve is compared with itself at every delay (autocorrelation). A steady beat makes it repeat at the beat period and its multiples.',
    'Every tempo in the chosen range is scored by how strongly the curve repeats at one to four beats and at the half-beats between; the best is then sharpened by fitting a line through the repeats.',
    'Taps are timed in the page and turned into a tempo by fitting a straight line through your latest sixteen taps.',
  ],
  faq: [
    {
      q: 'Why does it say 70 when the song feels like 140?',
      a: 'Both describe the same pulse, counted at different speeds. The estimate is always reported within the tempo range you choose, which spans one octave, so pick the range that fits the style; the half-time and double-time figures are shown alongside.',
    },
    {
      q: 'How accurate is the estimate?',
      a: 'For music with a steady beat it is usually within a few tenths of a BPM; the tests check drum patterns from 90 to 174 BPM to within 0.3. Songs that speed up, rubato playing and beatless ambient music give weaker results, and the beat clarity reading says so.',
    },
    {
      q: 'Does it work on a whole DJ mix?',
      a: 'It analyses the first ten minutes of a file and reports one tempo for them. A mix whose tempo changes will give the most common one, or a weak result.',
    },
    {
      q: 'Which formats can I use?',
      a: 'Any audio file your browser can decode, including MP3, WAV, AAC and M4A, FLAC and Ogg in most browsers. Files up to 512 MB are accepted.',
    },
    {
      q: 'Is my music uploaded?',
      a: 'No. Decoding, analysis and playback happen in your browser, and nothing is sent or stored.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Find BPM',
    intent: 'inspect',
    relevance: 30,
  },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
