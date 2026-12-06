import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders media/video-converter set to MP4, copying the picture when it is
 * already H.264. QuickTime files are what people bring here, from iPhones and Macs.
 */
export default defineTool({
  slug: 'mov-to-mp4',
  category: 'media',
  title: 'MOV to MP4 Converter',
  description:
    'Turn a MOV clip from an iPhone or QuickTime into an MP4 that plays and uploads almost anywhere, copied without re-encoding when it can be.',
  intro:
    'MOV is the QuickTime format iPhones and Macs record in, and plenty of upload forms, editors and TVs would rather have MP4. Drop the .mov file here and save it as MP4 with H.264 video.\n\nWhat happens depends on what is inside. When the picture is already H.264, as with an iPhone set to Most Compatible, it is copied into the MP4 as it is: nothing is lost and it takes seconds. AAC sound is copied too, as is Opus; other sound is re-encoded to AAC where this browser can. A clip in HEVC, which recent iPhones record by default, has to be re-encoded to H.264, and that works only where this browser can read HEVC; where it cannot, the page says so before you start. The file stays on your device.',
  keywords: [
    'convert mov to mp4',
    'quicktime to mp4',
    'iphone video to mp4',
    'mov file converter',
    'hevc mov to mp4',
    '.mov to .mp4',
    'mov to h264',
    'change mov to mp4',
  ],
  faq: [
    {
      q: 'Will converting my MOV lose quality?',
      a: 'Not if its picture is H.264: it is copied into the MP4 untouched, so the result looks exactly like the original. An HEVC clip is re-encoded at a bit rate close to its own, which loses a little detail.',
    },
    {
      q: 'How do I know whether my clip will be copied or re-encoded?',
      a: 'After you drop it in, the page reads the file and shows the codec it found and what it will do, Copied, not re-encoded or Re-encoded, along with an estimated size, before anything is written.',
    },
    {
      q: 'Why does my iPhone video say it cannot be converted here?',
      a: 'Recent iPhones record in HEVC, and turning that into H.264 means decoding it first. Browsers without an HEVC decoder cannot, and the page names that as the reason. Another browser may be able to, or set the iPhone camera to Most Compatible for future clips.',
    },
    {
      q: 'Is the sound kept?',
      a: 'AAC sound, the usual kind in a MOV, is copied as it is, and so is Opus. Other sound is re-encoded to AAC; a browser that cannot encode AAC would give a silent video, and the page warns you of that before you convert.',
    },
    {
      q: 'Are the location and other details kept?',
      a: 'No. Only the picture and the sound go into the MP4; tags such as where the clip was recorded, chapters and subtitles are left out. Files up to 2 GB are taken.',
    },
  ],
  accepts: {
    kinds: ['video/quicktime'],
    maxFiles: 1,
    action: 'Convert to MP4',
    intent: 'convert',
    relevance: 90,
    bestFor: ['video/quicktime'],
  },
  produces: { kinds: ['video/mp4'] },
  preset: { of: 'media/video-converter', values: { format: 'mp4', method: 'auto' } },
});
