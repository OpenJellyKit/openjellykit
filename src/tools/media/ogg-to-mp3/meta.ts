import { defineTool } from '@/lib/tool';

/*
 * A preset: renders media/audio-to-mp3 at 192 kbps CBR for turning OGG Vorbis voice notes, game
 * audio and web clips into universally playable MP3 files.
 */
export default defineTool({
  slug: 'ogg-to-mp3',
  category: 'media',
  title: 'OGG to MP3 Converter',
  description:
    'Turn OGG Vorbis audio clips and voice notes into 192 kbps MP3 files locally in your browser with LAME. Batch conversion and zip download included.',
  intro:
    'OGG audio from messaging apps, game assets and open-source tools does not play natively on every phone or editor. Drop one or more .ogg files here and save them as standard 192 kbps MP3s that open everywhere.\n\nDecoding uses your browser and encoding runs LAME locally in a background worker, so your audio stays private on your device. Switch to 128 kbps mono for voice clips or 320 kbps for music.',
  keywords: [
    'convert ogg to mp3',
    'ogg vorbis to mp3',
    'oga to mp3',
    'batch ogg to mp3',
    '.ogg to .mp3',
    'voice note ogg to mp3',
    'ogg audio converter',
  ],
  faq: [
    {
      q: 'Does OGG to MP3 work in Safari?',
      a: 'Chrome, Edge and Firefox decode Ogg Vorbis natively. Some Safari versions cannot decode Ogg Vorbis directly; if yours cannot, the tool reports it clearly instead of producing a broken file.',
    },
    {
      q: 'Which bitrate should I pick for OGG voice notes?',
      a: '192 kbps is selected by default for music and general audio. For speech or voice messages, switching Bitrate to 128 kbps and Channels to Mono produces much smaller files.',
    },
    {
      q: 'Can I convert multiple OGG files together?',
      a: 'Yes. Drop a batch of OGG files and save each MP3 individually or download them all in one zip.',
    },
  ],
  accepts: {
    kinds: ['audio/ogg'],
    action: 'Convert to MP3',
    intent: 'convert',
    relevance: 76,
    bestFor: ['audio/ogg'],
  },
  produces: { kinds: ['audio/mpeg'] },
  preset: { of: 'media/audio-to-mp3', values: { mode: 'cbr', bitrate: '192' } },
});
