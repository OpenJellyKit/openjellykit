import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'webcam-photo',
  category: 'media',
  title: 'Webcam Photo',
  description:
    'Take photos with your webcam or phone camera, with a countdown, a mirrored preview and the camera’s full resolution, saved as JPEG or PNG.',
  intro:
    'Turn on the camera, frame yourself in the live preview and take a photo, straight away or after a 3, 5 or 10 second countdown. Each photo is taken at the full resolution the camera delivers, not the size of the preview, and saved as JPEG or PNG. On a phone you can switch between the front and back camera.\n\nThe preview is mirrored by default, as people expect when they see themselves, but photos are saved the right way round unless you choose otherwise. The picture never leaves this tab: nothing is uploaded, and photos are gone when you close the page.',
  keywords: [
    'take a picture',
    'selfie',
    'camera online',
    'webcam capture',
    'webcam snapshot',
    'photo booth',
    'profile picture',
    'id photo',
    'mirror camera',
    'self timer',
    'front camera',
  ],
  related: [
    'media/webcam-recorder',
    'media/voice-recorder',
    'media/screen-recorder',
    'image/image-resizer',
  ],
  howItWorks: [
    'The browser asks for permission to use the camera the first time, then shows a live preview. Choose a resolution, and the camera picks the nearest size it supports.',
    'Take photo draws the current frame onto a canvas at the camera’s own resolution and encodes it as JPEG at the quality you choose, or as lossless PNG.',
    'Mirror the preview only changes what you see. Save photos mirrored flips the saved picture too, for when you want it exactly as the preview shows it.',
    'Up to 20 photos are kept in the page at once, to download one by one or together in a zip.',
  ],
  faq: [
    {
      q: 'Are my photos uploaded?',
      a: 'No. The camera picture goes into this browser tab and stays there. Photos are made in the page and kept in memory until you download them or close the page.',
    },
    {
      q: 'Why does the preview look flipped?',
      a: 'It is mirrored, like a bathroom mirror, because that is how people expect to see themselves. The saved photo is the right way round, so text on your shirt reads correctly, unless you turn on Save photos mirrored.',
    },
    {
      q: 'What resolution will my photo be?',
      a: 'The size the camera actually delivers, shown under the preview. Best asks for the largest the camera offers; laptop webcams usually give 1280 × 720 or 1920 × 1080, phone cameras more.',
    },
    {
      q: 'The browser will not let me use the camera. What can I do?',
      a: 'If you refused permission earlier, select the icon at the left of the address bar (on a phone, the settings for this site), set the camera to Allow and try again. If another app is using the camera, close it first.',
    },
  ],
  produces: { kinds: ['image/jpeg', 'image/png'] },
});
