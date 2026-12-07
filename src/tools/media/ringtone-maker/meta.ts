import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ringtone-maker',
  category: 'media',
  title: 'Ringtone Maker',
  description:
    'Cut a ringtone from a song or a video: mark the part on the waveform, add fades, even out the volume and save it as MP3 or WAV in your browser.',
  intro:
    'Drop in a song, a voice memo or a video, and its sound appears as a waveform. Drag the two handles to the part you want, or type exact start and end times, and press 15, 30 or 40 seconds to set the length. Play the selection, looped if you like, to hear exactly what the ringtone will be, with its fades.\n\nA fade in and a fade out soften the edges of the cut, and Normalize volume brings a quiet intro up so the phone can be heard across a room. Save the result as an MP3, which almost every phone plays, or as an uncompressed WAV. The file is decoded and cut on your own device and is never uploaded.',
  keywords: [
    'make ringtone',
    'ringtone cutter',
    'mp3 ringtone',
    'song to ringtone',
    'custom ringtone',
    'ringtone from song',
    'ringtone from video',
    'cut song for ringtone',
    'notification sound',
    'alarm tone',
    'text tone',
    'ringtone creator',
  ],
  related: [
    'media/audio-trimmer',
    'media/audio-to-mp3',
    'media/audio-fade',
    'media/normalize-audio',
    'media/extract-audio-from-video',
    'media/voice-recorder',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the file, or the soundtrack of a video, into samples, and the tool draws them as a waveform. An uncompressed WAV is read directly. Which compressed formats open depends on the browser.',
    'The selection is cut at the nearest sample. Normalize volume then scales it so its loudest peak sits at -1 dBFS, and the fades bring each end down to silence along a smooth curve.',
    'The preview plays the same selection at the same level through the same fade curve, so the cut, the volume and the fades you hear are the ones that are saved.',
    'MP3 is encoded by a self-hosted WebAssembly build of LAME in a background worker, at 128, 192 or 256 kbps. The first MP3 downloads the encoder (about 130 KB) from this site; WAV is written as 16-bit PCM with nothing extra to load.',
  ],
  faq: [
    {
      q: 'How long should a ringtone be?',
      a: 'Thirty seconds is a safe length. Most phones stop ringing and go to voicemail after 20 to 30 seconds, and many play no more than the first 30 to 40 seconds of a ringtone file, so the tool mentions it when your selection is longer than 40 seconds. It still saves whatever length you choose.',
    },
    {
      q: 'How do I use the MP3 as a ringtone on an Android phone?',
      a: 'Save the MP3 to the phone, then open Settings, Sound, Phone ringtone and add it from your files. Many file managers and music players also offer "Set as ringtone" when you press and hold the file. The exact names of the menus differ between phone makers.',
    },
    {
      q: 'Does it make M4R files for an iPhone?',
      a: 'No. An iPhone only takes ringtones in its own M4R format, which holds AAC audio. This tool has no AAC encoder, and it will not rename an MP3 to .m4r and call it one. Save the MP3 or WAV, then either import it into a music-making app on the phone that can export a ringtone, or convert it to M4R on a computer and sync it to the phone.',
    },
    {
      q: 'Should I choose MP3 or WAV?',
      a: 'MP3 for a phone: at 192 kbps a 30-second ringtone is about 700 KB and sounds clean on a phone speaker. WAV is uncompressed 16-bit audio, about seven times larger, and is the better choice when you will edit the clip further or convert it yourself.',
    },
    {
      q: 'Does it work offline?',
      a: 'Opening a file, trimming, previewing and saving WAV work offline once this page has been opened. MP3 needs the encoder, a 130 KB file fetched from this site the first time you make an MP3; after that MP3 works offline too.',
    },
    {
      q: 'Which files can I use, and how large?',
      a: 'Anything your browser can decode: MP3, WAV, M4A, AAC, FLAC, OGG, Opus and WebM audio, and MP4, MOV or WebM video with a soundtrack. Files up to 512 MB and about 23 minutes of 48 kHz stereo are taken, because the whole track is decoded into memory to draw its waveform.',
    },
  ],
  accepts: {
    kinds: ['audio/*', 'video/*'],
    maxFiles: 1,
    action: 'Make a ringtone',
    intent: 'create',
    relevance: 30,
  },
  produces: { kinds: ['audio/mpeg', 'audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
