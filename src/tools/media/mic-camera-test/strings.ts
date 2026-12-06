import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/mic-camera-test', {
  testWhat: 'Test',
  testBoth: 'Microphone and camera',
  testMicrophone: 'Microphone only',
  testCamera: 'Camera only',
  callProcessing: 'Call sound processing',
  callProcessingHelp:
    'Echo cancellation, noise suppression and automatic gain, as video calls use them.',
  resolution: 'Camera resolution to ask for',
  best: 'Best available',
  r1080: '1080p (1920 × 1080)',
  r720: '720p (1280 × 720)',
  r480: '480p (640 × 480)',
  mirror: 'Mirror the preview',
  mirrorHelp: 'Shows you as in a mirror, as most call apps do. Only the preview is flipped.',

  devicesPane: 'Devices',
  microphones: 'Microphones',
  cameras: 'Cameras',
  speakers: 'Speakers',
  noneFound: 'None found',
  speakersNotListed: 'This browser does not list speakers to web pages.',
  namesHidden:
    'The browser hides device names until you allow access. Turn on the microphone or camera and the real names appear here.',
  namesHiddenMicrophone:
    'The browser hides device names until you allow access. Turn on the microphone and the real names appear here.',
  namesHiddenCamera:
    'The browser hides device names until you allow access. Turn on the camera and the real names appear here.',
  unnamedSpeaker: (number: number) => `Speaker ${number}`,
  refresh: 'Refresh list',

  microphone: 'Microphone',
  defaultMicrophone: 'Default microphone',
  microphonePane: 'Microphone',
  micOn: 'Turn on microphone',
  micOff: 'Turn off microphone',
  micStarting: 'Asking for the microphone…',
  micOffTitle: 'The microphone is off',
  micOffText: 'Turn it on and speak: the bar should move with your voice.',
  inputLevel: 'Input level',
  levelText: (db: string) => `${db} dBFS`,
  silent: 'Silent',
  levelHint:
    'Speak at your usual distance. The bar should reach about the middle; if it stays at the left, the microphone is muted or too far away.',
  micEnded: 'The microphone stopped. It may have been unplugged or taken by another app.',
  noLevel:
    'This browser cannot show a level (it has no Web Audio), but the microphone is on and its settings are below.',

  camera: 'Camera',
  defaultCamera: 'Default camera',
  cameraPane: 'Camera',
  camOn: 'Turn on camera',
  camOff: 'Turn off camera',
  camStarting: 'Asking for the camera…',
  camOffTitle: 'The camera is off',
  camOffText: 'Turn it on to see the picture other people would see.',
  previewLabel: 'Camera preview',
  cameraEnded: 'The camera stopped. It may have been unplugged or taken by another app.',
  cameraHidden:
    'The camera was turned off while this page was hidden, so it is not left running unseen. Turn it on again to carry on.',

  deliveredHeading: 'What the browser delivered',
  device: 'Device',
  sampleRate: 'Sample rate',
  channels: 'Channels',
  mono: '1 (mono)',
  stereo: '2 (stereo)',
  channelCount: (count: number) => `${count}`,
  echoCancellation: 'Echo cancellation',
  noiseSuppression: 'Noise suppression',
  autoGain: 'Automatic gain',
  latency: 'Latency',
  on: 'On',
  off: 'Off',
  notReported: 'Not reported',
  hertz: (value: string) => `${value} Hz`,
  milliseconds: (value: string) => `${value} ms`,
  frameSize: 'Resolution',
  size: (width: number, height: number) => `${width} × ${height}`,
  aspect: 'Aspect ratio',
  ratio: (width: number, height: number) => `${width}:${height}`,
  frameRate: 'Frame rate',
  fps: (value: string) => `${value} fps`,
  facing: 'Facing',
  facingUser: 'Front (towards you)',
  facingEnvironment: 'Back (away from you)',
  facingOther: (value: string) => value,
  maximum: 'Most the camera offers',
  maximumValue: (size: string, rate: string) => `${size} at up to ${rate}`,
  notListedByBrowser: 'This browser does not say',

  testSound: 'Play a test sound',
  testSoundHint: 'A short two-note chime through the default speakers or headphones.',
  noSound: 'This browser cannot play a test sound (it has no Web Audio).',

  privacy:
    'Everything happens in this tab. Nothing is recorded, uploaded or kept, and each device is released when you turn it off or leave the page; the camera also turns off when the page is hidden.',
  privacyMicrophone:
    'Everything happens in this tab. Nothing is recorded, uploaded or kept, and the microphone is released when you turn it off or leave the page.',
  privacyCamera:
    'Everything happens in this tab. Nothing is recorded, uploaded or kept, and the camera is released when you turn it off, leave the page or hide it.',
});
