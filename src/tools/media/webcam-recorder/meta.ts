import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'webcam-recorder',
  category: 'media',
  title: 'Webcam Recorder',
  description:
    'Record video from your webcam or phone camera, with or without the microphone, pause and resume, then play it back and download it.',
  intro:
    'Turn on the camera, check yourself in the live preview, choose a camera and microphone if you have more than one, and press Record. You can pause and carry on, watch the take back in the page, and download it if you are happy with it, or discard it and record again.\n\nThe video goes from your camera into this tab and nowhere else: nothing is uploaded, and the recording is gone when you close the page. Recordings run for up to 30 minutes and are saved in the format your browser records, WebM in Chrome, Edge and Firefox and MP4 in Safari.',
  keywords: [
    'record video',
    'video recorder',
    'camera recorder',
    'record yourself',
    'video message',
    'video selfie',
    'record from camera',
    'webcam video',
    'self recording',
    'video note',
  ],
  related: [
    'media/webcam-photo',
    'media/screen-recorder',
    'media/voice-recorder',
    'media/trim-video',
    'media/video-converter',
    'media/compress-video',
  ],
  howItWorks: [
    'The browser asks for permission to use the camera, and the microphone when Record sound is on, then shows a live preview. The preview is muted so the microphone does not hear itself.',
    'Recording uses the browser’s own recorder: WebM (VP8 or VP9 with Opus sound) in Chrome, Edge and Firefox, MP4 (H.264 with AAC sound) in Safari. The file is named for the format it really is in.',
    'Pausing stops the recording without ending it; the paused time is left out. A recording stops by itself after 30 minutes or 500 MB and keeps everything up to that point.',
    'Mirror the preview only flips what you see. The recording is saved the right way round.',
  ],
  faq: [
    {
      q: 'Is my video uploaded anywhere?',
      a: 'No. The camera picture and sound go into this browser tab and stay there. Nothing is sent to a server and nothing is stored after you close or reload the page, so download the recording first.',
    },
    {
      q: 'Why is the file WebM and not MP4?',
      a: 'Chrome, Edge and Firefox record WebM; Safari records MP4. Modern players and video sites accept both. If you need MP4 from a WebM recording, a video converter can change it.',
    },
    {
      q: 'How long can I record?',
      a: 'Up to 30 minutes or 500 MB per recording, whichever comes first, because the video is held in the page’s memory until you download it. The recording then stops by itself and keeps what was recorded.',
    },
    {
      q: 'The browser will not let me use the camera or microphone. What can I do?',
      a: 'If you refused permission earlier, select the icon at the left of the address bar (on a phone, the settings for this site), set the camera and microphone to Allow and try again. If another app is using the camera, close it first.',
    },
    {
      q: 'Is the recording mirrored like the preview?',
      a: 'No. The preview is mirrored so it feels like looking in a mirror, but the recording is saved as the camera sees it, so writing reads the right way round.',
    },
  ],
  produces: { kinds: ['video/webm', 'video/mp4'] },
});
