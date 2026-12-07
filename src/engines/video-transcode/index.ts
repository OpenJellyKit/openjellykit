/**
 * Video transcode engine: cut, rotate, mute and re-encode videos with the browser's own codecs
 * (WebCodecs) and small container libraries, with a lossless path that copies samples untouched.
 * `inspectVideo`, `videoCapabilities` and `runVideoJob` need a browser page; `planJob` and the
 * table, geometry and writing helpers run anywhere. Pure barrel for tree-shaking. See README.md.
 */
export { inspectVideo, prepareJob, runVideoJob, videoCapabilities } from './browser';
export { proveVideoEncoder, PROOF_SECONDS, resetVideoProofs } from './capabilities';
export { playbackMime } from './client';
export {
  AAC_CODEC,
  AVC_PROFILES,
  OPUS_CODEC,
  audioFamily,
  avcCodecString,
  avcLevel,
  bitrateFloor,
  chooseBitrate,
  copyableVideo,
  videoFamily,
  vp9CodecString,
} from './codecs';
export {
  CONCAT_AUDIO_SLACK,
  ConcatRefusal,
  DEFAULT_CONCAT_REQUEST,
  FIRST_SAMPLE_PROBE_BYTES,
  MAX_CONCAT_OUTPUT_BYTES,
  NO_CONCAT_CAPABILITIES,
  audioCopyObstacles,
  audioShortfall,
  clipLength,
  clipShownSize,
  clipTransform,
  concatAudioTarget,
  concatAudioTiming,
  concatCanvas,
  concatFrameRate,
  concatVideoTiming,
  copyObstacles,
  planConcat,
  planNeedsNoCodecs,
  spliceFacts,
  startsOnResetFrame,
  type ConcatAudioObstacle,
  type ConcatAudioPlan,
  type ConcatAudioTile,
  type ConcatCapabilities,
  type ConcatClip,
  type ConcatClipPlan,
  type ConcatNote,
  type ConcatObstacle,
  type ConcatPlan,
  type ConcatProblem,
  type ConcatRequest,
  type ConcatTiming,
  type ConcatVideoPlan,
  type SpliceFacts,
} from './concat';
export {
  clipStill,
  concatCapabilities,
  inspectClip,
  prepareConcat,
  runVideoConcat,
} from './concat-page';
export { runConcat, type ConcatIO } from './concat-run';
export { demux, opusHeadFromDops, type Demuxed, type TrackSamples } from './demux';
export {
  BOOMERANG_FRAME_BUDGET,
  BOOMERANG_MAX_SECONDS,
  BOOMERANG_MAX_SIDE,
  GAIN_CEILING_DB,
  MAX_GAIN_DB,
  MAX_OVERLAYS,
  MAX_REPEAT,
  MAX_REPEAT_OUTPUT_BYTES,
  MAX_REPEAT_OUTPUT_SECONDS,
  MIN_GAIN_DB,
  longestGroup,
} from './extras';
export { clipFromEncoded, encodeClipInPage, syntheticClip, type EncodedClip } from './fixtures';
export { decideGain, LevelChange } from './gain';
export {
  addRotation,
  applyTransform,
  centredCrop,
  describeMatrix,
  evenRound,
  evenSize,
  fitCrop,
  fitSize,
  frameTransform,
  isQuarterTurn,
  matrixFromFixed,
  normalizeRotation,
  rectToCoded,
  rotateMatrix,
  rotationMatrix,
  shownSize,
} from './geometry';
export { runPlan, type JobIO } from './job';
export { editBox, finishMp4, listBoxes, patchMoov, PieceWriter, type TrackEdits } from './mp4-out';
export {
  createSink,
  writableColorSpace,
  type AudioTrackSpec,
  type DecoderConfigMeta,
  type Sink,
  type VideoTrackSpec,
} from './mux';
export { DecodeOrder, type OrderedChunk } from './order';
export {
  ELEMENT_FALLBACK_RATE,
  KEYFRAME_INTERVAL,
  MAX_OUTPUT_RATE,
  MAX_SPEED,
  MIN_SPEED,
  MIN_VIDEO_BITRATE,
  OVERHEAD_PER_SECOND,
  elementFrameTimes,
  encodeGeometry,
  keyframeFor,
  needsPixels,
  outputChoices,
  outputFrameRate,
  planJob,
  planToSize,
  probeSize,
  resolveRange,
  type OutputChoice,
} from './plan';
export {
  boomerangSpan,
  passShape,
  recordingSink,
  repeatAudioTiming,
  repeatVideoRange,
  repeatVideoTiming,
  type PassShape,
  type RepeatTiming,
} from './repeat';
export { DEFAULT_REQUEST, makeRequest, NO_CAPABILITIES } from './request';
export {
  AUDIO_PREROLL,
  TIME_EPSILON,
  audioRange,
  copyTiming,
  editShown,
  editStart,
  frameSlots,
  keyframeAtOrBefore,
  keyframeTimes,
  makeTable,
  outputTime,
  presentationTime,
  tableEnd,
  videoRange,
  type CopyTiming,
  type EditEntry,
  type EditTiming,
  type SampleRange,
} from './timeline';
export { bytesOf, mixChannels, until } from './transcode';
export type * from './types';
export { STALL_SECONDS, stalledError, Watchdog, type Clock } from './watchdog';
export { writeVideoFile, type RawSample } from './write';
