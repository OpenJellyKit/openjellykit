import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/video-transcode', {
  emptyFile: 'This file is empty.',
  noVideo: 'This file has no video track.',
  damaged: 'This video file is damaged or incomplete, so it cannot be read.',
  emptyRange: 'The end of the clip must come after its start.',
  startPastEnd: 'The start time is past the end of the video.',
  nothingToDo: 'Nothing would change: choose a cut, a rotation, a flip or another change.',
  noAudioToRemove: 'This video has no sound to remove.',
  cannotReencode: 'This browser cannot re-encode video.',
  cannotReencodeDetail:
    'Re-encoding needs WebCodecs, which current Chrome, Edge and Safari have, and Firefox on computers. What works here without it: removing the sound, rotating with the rotation setting, and a fast cut at a keyframe, all on MP4 or MOV files.',
  encoderFailedTestDetail:
    'Its video encoder accepted the settings but failed a short test encode, so nothing was started. What works here without it: removing the sound, rotating with the rotation setting, and a fast cut at a keyframe, all on MP4 or MOV files.',
  cannotDecode: 'This browser cannot read the picture in this file.',
  cannotDecodeDetail:
    'Its video codec may be one this browser lacks, such as HEVC or AV1. The same file may work in another browser, or once converted to MP4 (H.264).',
  cannotEncodeSize: (width: number, height: number) =>
    `This browser cannot encode video of ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels.`,
  cannotEncodeSizeDetail: 'Choose a smaller size, or try another browser.',
  encodeFailed: 'The browser’s video encoder stopped with an error.',
  encodeFailedDetail:
    'This can happen when a phone runs short of memory. Try a shorter clip, a smaller size, or another browser.',
  codecsStalled: 'This browser’s video codecs stopped responding, so the video was not re-encoded.',
  codecsStalledDetail: (seconds: number) =>
    `Nothing was decoded or encoded for ${seconds} seconds, so the work was stopped and its memory released. Removing the sound, rotating with the rotation setting and a fast cut at a keyframe still work here on MP4 and MOV files: they copy the video without re-encoding it. Another browser may re-encode this one.`,
  decodeFailed: 'The browser’s video decoder could not read part of this file.',
  decodeFailedDetail: 'The file may be damaged there, or use a feature this browser lacks.',
  tooLong: (minutes: number) =>
    `The sound of this clip is too long to change its speed here; the most is about ${minutes} minutes.`,
  outputTooLarge: 'The result would be too large to assemble in this browser’s memory.',
  outputTooLargeDetail: 'Cut a shorter clip, or choose a lower quality.',
  badSpeed: 'Choose a speed from 0.25× to 4×.',
  noEncoder: (codec: 'avc' | 'vp9' | 'vp8') =>
    `This browser has no ${{ avc: 'H.264', vp9: 'VP9', vp8: 'VP8' }[codec]} encoder for this video.`,
  noEncoderDetail: 'Choose another format, or try another browser.',
  targetTooSmall: (megabytes: string) =>
    `That size is too small for this video: even the lowest picture quality needs about ${megabytes} MB.`,
  targetTooSmallDetail: 'Choose a larger size, a smaller picture or a lower frame rate.',
  // Repeat, boomerang, sound level and overlays.
  badRepeat: (most: number) => `Choose to play the clip from 1 to ${most} times.`,
  repeatTooLong: (minutes: number) =>
    `The result would be longer than ${minutes} minutes, the most this browser can assemble here.`,
  repeatTooLarge: (megabytes: number) =>
    `The result would be larger than about ${megabytes.toLocaleString('en-US')} MB, the most this browser can assemble here.`,
  repeatTooLargeDetail: 'Play it fewer times, or use a shorter clip.',
  repeatOpenGop:
    'This video stores its frames in an order that cannot be repeated without re-encoding.',
  repeatOpenGopDetail: 'Choose an exact cut, which re-encodes the picture.',
  boomerangAlone: 'A boomerang cannot be combined with a change of speed or frame rate.',
  boomerangNeedsIndex:
    'Playing backwards needs an MP4 or MOV file whose picture this browser can decode.',
  boomerangNeedsIndexDetail:
    'Convert the video to MP4 (H.264) first, or try another browser. Repeating it still works.',
  boomerangTooLong: (seconds: number) =>
    `A boomerang can be made from up to ${seconds} seconds of video; choose a shorter part.`,
  boomerangKeyframes: (seconds: string) =>
    `This video’s keyframes are up to ${seconds} seconds apart, too far to play it backwards in this browser’s memory.`,
  boomerangKeyframesDetail:
    'Choose a shorter part, or a video recorded by a phone or camera, which places keyframes closer together.',
  badGain: (low: number, high: number) => `Choose a change of volume from ${low} to +${high} dB.`,
  noSoundForGain: 'This video has no sound to make louder or quieter.',
  cannotEncodeSound: 'This browser cannot encode sound, so it cannot change the volume.',
  cannotEncodeSoundDetail:
    'Changing the volume needs an audio encoder (WebCodecs), which this browser does not offer here. Current Chrome, Edge and Firefox have one. The picture would be copied untouched.',
  badOverlay: 'Each image drawn on the video needs a size and an end after its start.',
  tooManyOverlays: (most: number) => `At most ${most} images can be drawn on one video.`,
});
