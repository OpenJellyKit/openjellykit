import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/media-capture', {
  microphone: 'microphone',
  camera: 'camera',
  cameraAndMicrophone: 'camera or microphone',
  screen: 'screen',

  notSecure: 'Capture needs a secure (https) connection, and this page was not opened over one.',
  notSecureHint: 'Open the page with an address that starts with https:// and try again.',
  noMediaDevices: 'This browser does not let web pages use a microphone or camera.',
  noMediaDevicesHint: 'A current version of Chrome, Edge, Firefox or Safari can.',
  noScreenCapture: 'This browser cannot record the screen.',
  noScreenCaptureHint:
    'Screen capture works in desktop Chrome, Edge, Firefox and Safari. Phones and tablets do not offer it to web pages.',
  noRecorder: 'This browser cannot record audio or video from a web page.',
  noRecorderHint: 'A current version of Chrome, Edge, Firefox or Safari can.',

  denied: (device: string) => `The browser was not allowed to use the ${device}.`,
  deniedHint: (device: string) =>
    `To allow it again, select the icon at the left of the address bar (on a phone, open the settings for this site), set the ${device} to Allow, then try again. If you chose Block before, the browser will not ask a second time.`,
  screenDenied: 'Nothing is being shared: the choice was cancelled or the browser refused.',
  screenDeniedHint:
    'Press Start again and choose a screen, window or tab. On a Mac, the browser may also need Screen Recording permission in System Settings, Privacy & Security.',
  notFound: (device: string) => `No ${device} was found.`,
  notFoundHint: 'Connect one, or check that it is switched on and not disabled, then try again.',
  notReadable: (device: string) =>
    `The ${device} could not be started. Another app or tab may be using it.`,
  notReadableHint: 'Close other apps or tabs that might be using it, then try again.',
  overconstrained: (device: string) =>
    `The ${device} cannot provide the settings that were asked for.`,
  overconstrainedHint: 'Choose a lower resolution or another device.',
  aborted: (device: string) => `The ${device} stopped before it could start.`,
  abortedHint: 'Try again. If it keeps happening, reconnect the device or restart the browser.',
  blocked: (device: string) => `This page is not allowed to use the ${device}.`,
  blockedHint: 'A browser, system or organisation policy is blocking it.',
  cannotStart: (device: string) => `The ${device} could not be started.`,

  recorderFailed: 'The browser stopped the recording because of an error.',
  recorderFailedHint: 'What was recorded before the error has been kept.',
  cannotRecord: 'The browser could not start recording.',
  cannotRecordHint: 'Try again, or try another browser.',

  noSound: 'No sound is reaching the page.',
  noSoundHint:
    'The browser may be waiting for a tap before it starts sound: tap or click anywhere on the page. If it stays silent, check that the microphone is not muted and is the input chosen in your system’s sound settings.',

  unnamedMicrophone: (n: number) => `Microphone ${n}`,
  unnamedCamera: (n: number) => `Camera ${n}`,
});
