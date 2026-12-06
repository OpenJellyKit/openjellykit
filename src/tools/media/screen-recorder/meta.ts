import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'screen-recorder',
  category: 'media',
  title: 'Screen Recorder',
  description:
    'Record your screen, a window or a browser tab, with your microphone and tab audio if you like, then watch it back and download it.',
  intro:
    'Press the button, choose a screen, a window or a single tab, and recording starts. Add your microphone to talk over it, and in Chrome or Edge the sound of a tab too: both are mixed into one soundtrack. Pause when you need to, stop from the page or with the browser’s own Stop sharing button, watch the result back and download it.\n\nThe recording is made in this tab: nothing is uploaded, and it is gone when you close the page. Screen recording needs a desktop browser; phones and tablets do not let web pages capture the screen.',
  keywords: [
    'record screen',
    'screen capture',
    'screencast',
    'record a tab',
    'record window',
    'screen recording with audio',
    'tutorial recording',
    'record desktop',
    'capture video of screen',
    'record presentation',
  ],
  related: [
    'media/webcam-recorder',
    'media/voice-recorder',
    'media/trim-video',
    'media/video-to-gif',
    'media/compress-video',
    'media/video-converter',
  ],
  howItWorks: [
    'The browser shows its own picker to choose a screen, window or tab, so this page only ever sees what you pick.',
    'Your microphone is asked for after you choose. With screen sound as well, the two are mixed with Web Audio into one track, because a recording holds a single soundtrack.',
    'Recording uses the browser’s own recorder: WebM in Chrome, Edge and Firefox, MP4 in Safari. The file is named for the format it really is in.',
    'Recording stops when you press Stop, when you stop sharing from the browser, or after 60 minutes or 1 GB, keeping everything up to that point.',
  ],
  faq: [
    {
      q: 'Is the recording uploaded anywhere?',
      a: 'No. The browser hands the picture to this tab, which records it in memory. Nothing is sent to a server, and the recording is gone when you close or reload the page, so download it first.',
    },
    {
      q: 'Why is there no sound from my screen?',
      a: 'Only Chrome and Edge let a page record screen sound, and only when you tick the option to share audio in their picker: for a tab on every system, for the whole screen on Windows and ChromeOS. Firefox and Safari record no screen sound; the microphone still works there.',
    },
    {
      q: 'Can I record on my phone or tablet?',
      a: 'No. Phone and tablet browsers do not let web pages capture the screen, so this tool says so instead of offering a button. Use the screen recorder built into the phone.',
    },
    {
      q: 'How long can I record?',
      a: 'Up to 60 minutes or 1 GB per recording, whichever comes first, because the video is held in the page’s memory until you download it. The recording then stops by itself and keeps what was recorded.',
    },
    {
      q: 'Does switching to another app stop the recording?',
      a: 'No. Recording carries on while you work in other windows. It stops when you press Stop recording here or the browser’s Stop sharing button.',
    },
  ],
  produces: { kinds: ['video/webm', 'video/mp4'] },
});
