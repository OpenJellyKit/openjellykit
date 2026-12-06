import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mic-camera-test',
  category: 'media',
  title: 'Microphone and Camera Test',
  description:
    'Check your microphone and webcam before a call: list your devices, see a live mic level and camera preview, and the resolution and settings you get.',
  intro:
    'Before a video call or a recording, check that the right microphone and camera work. The tool lists the microphones, cameras and (where the browser shares them) speakers this browser can see; lets you pick one; shows a live level bar for the microphone and a preview from the camera; and plays a short test sound through your speakers or headphones.\n\nIt also reports what the browser actually delivered, which is not always what was asked for: the camera’s resolution, aspect ratio and frame rate, the microphone’s sample rate and channels, and whether echo cancellation, noise suppression and automatic gain are on. Nothing is recorded or sent anywhere.',
  keywords: [
    'webcam test',
    'mic test',
    'test my microphone',
    'test my webcam',
    'camera check',
    'microphone check',
    'video call check',
    'meeting audio test',
    'webcam resolution',
    'is my mic working',
    'speaker test',
  ],
  related: [
    'media/sound-level-meter',
    'media/voice-recorder',
    'media/webcam-photo',
    'media/webcam-recorder',
    'media/screen-recorder',
    'media/guitar-tuner',
  ],
  howItWorks: [
    'Browsers hide the names of your devices until you allow access, so the lists show numbered entries at first. Turn on the microphone or the camera and the real names appear.',
    'The microphone and the camera are turned on separately, each only when you press its button. Call sound processing (echo cancellation, noise suppression, automatic gain) is on by default, as in a call; turn it off to hear the microphone as it is.',
    'The report under each device comes from what the browser says it delivered, and the camera’s resolution from the frames actually arriving. Where a browser does not report something, the tool says so rather than guess.',
    'Each device is released when you turn it off, choose another or leave the page. The camera also turns off when the page is hidden, so it is never left on unseen.',
  ],
  faq: [
    {
      q: 'Why do my devices show as Microphone 1 and Camera 1?',
      a: 'Browsers keep device names private until a page is allowed to use the microphone or camera. Turn either on, allow it when asked, and the list fills in with the real names.',
    },
    {
      q: 'The browser says it is not allowed to use my camera. What now?',
      a: 'Permission was refused earlier, so the browser no longer asks. Select the icon at the left of the address bar (on a phone, open the settings for this site), set the camera or microphone to Allow, and press the button again.',
    },
    {
      q: 'Why is my camera’s resolution lower than I asked for?',
      a: 'The size you choose is a request. The camera, its driver or the browser may deliver less, for example in low light, or when another app is using the camera. The report shows what is arriving, and, in browsers that say, the most the camera offers.',
    },
    {
      q: 'Why are my speakers not listed?',
      a: 'Some browsers do not tell pages about speakers at all. The test sound still plays through whatever output your system is using.',
    },
    {
      q: 'Is anything recorded?',
      a: 'No. The microphone level and the camera preview are shown in this tab only. Nothing is recorded, uploaded or stored.',
    },
  ],
});
