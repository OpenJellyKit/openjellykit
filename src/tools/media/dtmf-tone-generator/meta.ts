import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'dtmf-tone-generator',
  category: 'media',
  title: 'DTMF Tone Generator',
  description:
    'Turn a phone number into the dual-tone keypad sounds a phone makes when you dial it, to play or save as a WAV file.',
  intro:
    'Every key on a phone keypad sends two tones at once, one for its row and one for its column. Type a number, including * and #, and hear the exact sequence, or save it as a WAV for a phone system prompt, a test of a decoder, a radio project or a film soundtrack.\n\nSet how long each tone lasts and the gap between them, add pauses with commas, and dial words such as 1-800-FLOWERS as a keypad would. The A to D keys of the full sixteen-key pad are available too. Everything is calculated in your browser.',
  keywords: [
    'touch tone',
    'dial tone',
    'phone keypad sounds',
    'dial pad',
    'telephone tones',
    'dual tone multi frequency',
    'phoneword',
    'ivr',
  ],
  related: [
    'media/tone-generator',
    'media/audio-spectrogram',
    'media/frequency-sweep',
    'media/audio-inspector',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each key is the sum of a low tone (697, 770, 852 or 941 Hz, its row) and a high tone (1209, 1336, 1477 or 1633 Hz, its column), at equal level.',
    'Tones are calculated sample by sample and faded in and out over 5 milliseconds, so the keys do not click.',
    'Letters become keypad digits (ABC is 2, PQRS is 7, WXYZ is 9), unless you choose the A to D keys.',
  ],
  faq: [
    {
      q: 'Will these tones dial a real phone line?',
      a: 'They are standard DTMF tones, so equipment that listens for them will usually accept them when the timing is within what it expects; 100 ms tones with 100 ms gaps are well inside the usual limits. Only use them on systems you are allowed to control.',
    },
    {
      q: 'What sample rate should I choose?',
      a: '8 kHz matches a telephone line and makes the smallest file. 44.1 or 48 kHz suit video and audio editors. The highest tone, 1633 Hz, fits easily in all three.',
    },
    {
      q: 'What do the A, B, C and D keys do?',
      a: 'They are the fourth column of the full DTMF keypad, used by some radio, military and telephone exchange equipment. Ordinary phones do not have them.',
    },
    {
      q: 'How many keys can I dial?',
      a: 'Up to 200 keys at a time, and up to ten minutes of sound including pauses.',
    },
  ],
  produces: { kinds: ['audio/wav'] },
  limits: { maxTextBytes: 1024 },
});
