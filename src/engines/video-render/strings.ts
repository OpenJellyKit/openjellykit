import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/video-render', {
  noEncoder: 'This browser cannot make video files.',
  noEncoderDetail:
    'It has neither a video encoder a page can use (WebCodecs) nor a way to record a canvas. Updating the browser, or trying another, may help.',
  noSoundMp4: 'This browser cannot encode sound for an MP4 file.',
  noSoundWebm: 'This browser cannot encode sound for a WebM file.',
  offerWebm: 'Choose WebM to keep the sound: this browser can make a WebM video with sound.',
  offerMp4: 'Choose MP4 to keep the sound: this browser can make an MP4 video with sound.',
  noSoundAnywhere:
    'It has no sound encoder for either format. A video without sound can still be made here, or try another browser.',
  tooLong: (minutes: number) => `A video can be at most ${minutes} minutes long here.`,
  tooLongDetail: 'Every frame is encoded in this browser and the file is held in its memory.',
  encodeFailed: 'The browser’s video encoder stopped with an error.',
  encodeFailedDetail:
    'This can happen when a phone runs short of memory. Try a smaller size, a lower frame rate or a shorter video, or another browser.',
  soundFailed: 'The browser’s sound encoder stopped with an error.',
  soundFailedDetail: 'Try again without sound, or in another browser.',
  recordFailed: 'The browser stopped recording the video before it was finished.',
  recordFailedDetail: 'Keep this tab open and in front while it records, then try again.',
  soundUnavailable: 'This browser could not play the sound into the recording.',
  soundUnavailableDetail:
    'Recording a video with sound here needs the browser’s sound output. Try without sound, or in another browser.',
  outputTooLarge: (megabytes: number) =>
    `The video grew past ${megabytes.toLocaleString('en-US')} MB, more than this browser can be trusted to hold.`,
  outputTooLargeDetail: 'Choose a smaller size, a lower quality or a shorter video.',
});
