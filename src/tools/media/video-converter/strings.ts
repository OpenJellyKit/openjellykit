import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const CODEC = { avc: 'H.264', vp9: 'VP9', vp8: 'VP8' } as const;
type Codec = keyof typeof CODEC;

export const s = defineStrings('media/video-converter', {
  format: 'Convert to',
  mp4: 'MP4 (H.264)',
  webm: 'WebM',
  formatHelp:
    'MP4 with H.264 plays almost everywhere. WebM is the open format browsers and many sites use.',
  webmCodec: 'WebM video codec',
  vp9: 'VP9',
  vp8: 'VP8',
  webmCodecHelp:
    'VP9 gives a smaller file at the same quality; VP8 is older and plays on more old devices.',
  method: 'Method',
  auto: 'Copy when possible',
  reencode: 'Always re-encode',
  methodHelp:
    'When the picture is already H.264, it is copied into the MP4 untouched: instant and lossless. Re-encode only to fix a file that misbehaves.',
  dropTitle: 'Drop a video here',
  dropHint: 'MOV, MP4, WebM, MKV and other videos this browser can play; nothing is uploaded',
  chooseAnother: 'Choose another video',
  opening: 'Reading the video and asking this browser what it can encode',
  settings: 'Convert',
  save: 'Convert',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode',
  copying: 'Copying the video into the new file',
  reencoding: 'Re-encoding the video',
  reencodingSlow: 'Re-encoding the video while it plays (slower)',
  result: 'Your video',
  download: 'Download video',
  play: 'Play',
  pause: 'Pause',
  resultAlt: 'The converted video',
  done: (bytes: number) => `Done: ${formatBytes(bytes)}.`,
  facts: (container: string, codec: string, length: string) =>
    `${container} · ${codec} · ${length}`,
  unknownCodec: 'codec unknown',
  codecName: (family: string, raw: string) =>
    (
      ({ avc: 'H.264', hevc: 'HEVC', av1: 'AV1', vp9: 'VP9', vp8: 'VP8' }) as Record<string, string>
    )[family] ?? raw,
  // Readout
  output: 'Output',
  outputValue: (container: 'mp4' | 'webm', codec: Codec, sound: string | null) =>
    sound
      ? `${container.toUpperCase()} · ${CODEC[codec]} + ${sound}`
      : `${container.toUpperCase()} · ${CODEC[codec]}, no sound`,
  soundAac: 'AAC',
  soundOpus: 'Opus',
  soundCopiedName: 'original sound',
  how: 'How',
  copied: 'Copied, not re-encoded',
  reencodedValue: 'Re-encoded',
  estimate: 'Estimated size',
  lossless:
    'Lossless: the picture is copied into the new file untouched, so its quality is the original’s and it takes seconds.',
  reencodedNote:
    'The picture is re-encoded at a bit rate close to the original’s, which loses a little detail.',
  soundCopied: 'The sound is copied untouched.',
  soundReencoded: 'The sound is re-encoded.',
  noSound: 'This video has no sound.',
  soundDropped:
    'This browser cannot encode the sound for this format, so the result will be silent. Try the other format.',
  notMp4: 'This file is not MP4 or MOV, so this browser reads it by playing it, which is slower.',
  // Availability
  here: 'In this browser',
  choiceName: (container: 'mp4' | 'webm', codec: Codec) =>
    `${container.toUpperCase()} (${CODEC[codec]})`,
  available: 'Available',
  availableSilent: 'Available, but without the sound',
  whyNoWebcodecs:
    'Not available: this browser has no video encoders (WebCodecs). Current Chrome, Edge and Safari, and Firefox on computers, have them.',
  whyNoEncoder: (codec: Codec) => `Not available: this browser has no ${CODEC[codec]} encoder.`,
  whyCannotDecode:
    'Not available: this browser cannot read the picture in this file, so it cannot re-encode it.',
  copyAvailable: 'Available without re-encoding: the picture is already H.264',
});
