import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/video-frames', {
  cannotPlay: 'This browser cannot play this video file.',
  cannotPlayDetail:
    'It may use a format or codec this browser lacks: HEVC plays in only some browsers, and AVI or MKV files in few. The same file may work in another browser, or once converted to MP4 (H.264).',
  noPicture: 'This browser can play the sound of this file but cannot show its picture.',
  noPictureDetail:
    'The picture may use a codec this browser lacks, such as HEVC or AV1. The same file may work in another browser, or once converted to MP4 (H.264). A file with no picture at all, only sound, has no frames to take.',
  unknownLength:
    'This browser cannot tell how long this video is, so it cannot pick frames from it.',
  unknownLengthDetail:
    'Some recordings saved straight from a browser leave out their length. The same file may work in another browser, or once converted to MP4.',
  seekFailed: (time: string) => `This browser could not show the frame at ${time}.`,
  seekFailedDetail: 'The file may be damaged there. Try another time, or another browser.',
  tooManyFrames: (count: number, max: number) =>
    `That would take ${count.toLocaleString('en-US')} frames; the most this tool takes at once is ${max.toLocaleString('en-US')}.`,
  tooManyFramesDetail: 'Choose a longer interval, fewer frames or a shorter part of the video.',
  canvasTooLarge: (width: number, height: number) =>
    `A ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixel picture is more than this browser can draw.`,
  canvasLimit: (megapixels: string) =>
    `The limit here is about ${megapixels} megapixels. Choose fewer or smaller pictures.`,
  tooMuchMemory: (count: number, width: number, height: number) =>
    `${count.toLocaleString('en-US')} frames of ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels are too much to hold in memory.`,
  tooMuchMemoryDetail: 'Choose a shorter part of the video, fewer frames or a smaller size.',
  emptyRange: 'The end of the part to use must come after its start.',
});
