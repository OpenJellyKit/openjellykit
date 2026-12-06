import { defineTool } from '@/lib/tool';

/*
 * A preset of media/audio-to-mp3 tailored for M4A / M4B audio (voice memos, phone recordings
 * and AAC tracks), pre-set to 192 kbps CBR MP3 for broad playback compatibility.
 */
export default defineTool({
  slug: 'm4a-to-mp3',
  category: 'media',
  title: 'M4A to MP3 Converter',
  description:
    'Turn Apple M4A voice memos and AAC recordings into universal 192 kbps MP3 files right in your browser, with no uploads and batch download.',
  intro:
    'Phones, tablets and voice-memo apps save recordings as .m4a (AAC inside MP4), which older car stereos, presentation decks and some audio tools still refuse to open. Drop your M4A files here to transcode them to standard 192 kbps MP3 files that play everywhere.\n\nYour browser decodes the M4A locally and LAME encodes the MP3 on your device, so private interviews, meetings and rehearsals are never sent to a server. For spoken recordings, switching to Mono and 128 kbps cuts the file size even further.',
  keywords: [
    'convert m4a to mp3',
    'voice memo to mp3',
    'iphone voice memo to mp3',
    'm4b to mp3',
    'aac to mp3',
    'apple audio to mp3',
    'batch m4a to mp3',
    'm4a converter',
  ],
  faq: [
    {
      q: 'Will my phone voice memos work here?',
      a: 'Yes. Voice memos saved as .m4a contain AAC audio, which every current desktop and mobile browser can decode natively before LAME encodes it to MP3.',
    },
    {
      q: 'What settings work best for speech and interviews?',
      a: 'The default 192 kbps stereo works well for music and mixed audio. For a single-voice memo or interview, choosing Mono and 128 kbps (or VBR V5–V6) keeps speech crisp in a much smaller file.',
    },
    {
      q: 'What if an M4A file uses ALAC (Apple Lossless)?',
      a: 'Safari decodes ALAC inside M4A natively; other browsers may report that they cannot read the audio codec. AAC-encoded M4A files work across Chrome, Edge, Firefox and Safari.',
    },
    {
      q: 'Are my recordings uploaded to a server?',
      a: 'No. Both decoding and LAME MP3 encoding happen completely inside your browser tab, and after the first run the encoder works offline too.',
    },
    {
      q: 'Can I convert several M4A files in one go?',
      a: 'Yes. Select or drop as many M4A files as you like; each keeps its original filename with a .mp3 extension, and batches can be downloaded together as a zip.',
    },
  ],
  accepts: {
    kinds: ['audio/mp4'],
    action: 'Convert to MP3',
    intent: 'convert',
    relevance: 80,
    bestFor: ['audio/mp4'],
  },
  produces: { kinds: ['audio/mpeg'] },
  preset: { of: 'media/audio-to-mp3', values: { mode: 'cbr', bitrate: '192' } },
});
