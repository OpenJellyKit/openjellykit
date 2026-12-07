import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'voice-recorder',
  category: 'media',
  title: 'Voice Recorder',
  description:
    'Record your microphone in the browser with a live level meter and pause, then play it back and save it as WebM or M4A, or convert it to WAV or MP3.',
  intro:
    'Turn on the microphone, watch the level meter to check it is picking you up, and press Record. You can pause and carry on, play the take back, and download it in the format your browser records (WebM in Chrome, Edge and Firefox, M4A in Safari), converted to WAV for programs that want plain audio, or converted to MP3 for a small file that plays everywhere.\n\nThe sound goes from your microphone to this tab and nowhere else: nothing is uploaded and nothing is kept after you close the page, so download what you want to keep. A recording can run for up to 60 minutes.',
  keywords: [
    'audio recorder',
    'record audio',
    'microphone recorder',
    'mic recorder',
    'dictaphone',
    'voice memo',
    'voice note',
    'sound recorder',
    'record wav',
    'record mp3',
    'mp3 voice recorder',
    'mic test',
    'record podcast',
  ],
  related: [
    'media/audio-trimmer',
    'media/audio-to-wav',
    'media/audio-to-mp3',
    'media/ringtone-maker',
    'media/normalize-audio',
    'media/audio-volume',
    'media/webcam-recorder',
    'media/screen-recorder',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser asks for permission to use the microphone the first time. A level meter then shows the sound it is receiving, before anything is recorded.',
    'Recording uses the browser’s own recorder, so the format depends on the browser: WebM with Opus audio in Chrome, Edge and Firefox, M4A (AAC) in Safari. The file is named for the format it really is in.',
    'Voice clean-up turns on the echo cancellation, noise suppression and automatic level a call would use. Turn it off to record music or sound as it is.',
    'Convert to WAV decodes the recording in the browser and writes an uncompressed 16-bit WAV in a background worker, for recordings up to 20 minutes.',
    'Convert to MP3 decodes the recording the same way and encodes it with a self-hosted WebAssembly build of LAME in a background worker: 128 kbps for a mono recording, 192 kbps for stereo. The encoder (about 130 KB) is fetched from this site the first time you ask for an MP3, never before.',
  ],
  faq: [
    {
      q: 'Is my recording uploaded anywhere?',
      a: 'No. The audio goes from the microphone into this browser tab and stays there. Nothing is sent to a server and nothing is stored after you close or reload the page, so download the recording before you leave.',
    },
    {
      q: 'The browser says it is not allowed to use the microphone. What now?',
      a: 'Permission was refused earlier, so the browser no longer asks. Select the icon at the left of the address bar (on a phone, open the settings for this site), set the microphone to Allow and press Turn on microphone again.',
    },
    {
      q: 'Why is my file WebM and not MP3?',
      a: 'Browsers record in their own formats: WebM in Chrome, Edge and Firefox, M4A in Safari. None of them records MP3 directly. Press Convert to MP3 after recording and the take is encoded to MP3 on your device; Convert to WAV gives an uncompressed copy that almost every audio program reads. Both appear under the arrow beside Save.',
    },
    {
      q: 'How long can I record?',
      a: 'Up to 60 minutes or 200 MB per recording, whichever comes first; the recording then stops by itself and keeps everything up to that point. WAV and MP3 conversion are offered for recordings up to 20 minutes, because decoded audio takes much more memory.',
    },
    {
      q: 'Does it work offline?',
      a: 'Recording, playback, saving the recorded file and converting to WAV work offline once this page has been opened. MP3 uses an encoder that runs on your device but is fetched from this site the first time you convert to MP3; after that first MP3, it works offline too.',
    },
    {
      q: 'Can I record on my phone?',
      a: 'Yes, in current Safari on iPhone and iPad and in Chrome on Android. Keep the page open while recording: if the phone locks or you switch apps, the browser may stop the microphone.',
    },
  ],
  produces: { kinds: ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg'] },
});
