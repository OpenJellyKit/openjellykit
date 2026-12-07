/** Clockwise rotation in degrees. */
export type Rotation = 0 | 90 | 180 | 270;
export type Flip = 'none' | 'horizontal' | 'vertical';
export type OutputContainer = 'mp4' | 'webm';
export type VideoEncodeCodec = 'avc' | 'vp9' | 'vp8';
export type AudioEncodeCodec = 'aac' | 'opus';
export type VideoFamily = 'avc' | 'hevc' | 'av1' | 'vp9' | 'vp8' | 'other';
export type AudioFamily = 'aac' | 'opus' | 'mp3' | 'other';

/**
 * One track's index, in decode order, as read from an MP4/MOV sample table. Times are in the
 * track's own timescale. `mediaStart` and `delay` come from the edit list: the media time shown
 * first, and an empty stretch (seconds) before it.
 */
export type SampleTable = {
  timescale: number;
  count: number;
  dts: Float64Array;
  cts: Float64Array;
  duration: Float64Array;
  offset: Float64Array;
  size: Uint32Array;
  sync: Uint8Array;
  mediaStart: number;
  delay: number;
  /**
   * Seconds of the track the edit list shows from `mediaStart`, when it says: less than the
   * samples hold when a clip was trimmed by its edit list alone. Absent when it does not say.
   */
  shown?: number | null;
};

export type ColorSpace = {
  primaries?: 'bt709' | 'bt470bg' | 'smpte170m';
  transfer?: 'bt709' | 'smpte170m' | 'iec61966-2-1';
  matrix?: 'rgb' | 'bt709' | 'bt470bg' | 'smpte170m';
  fullRange?: boolean;
};

export type VideoTrackFacts = {
  /** WebCodecs codec string (`avc1.64001f`), or '' when unknown. */
  codec: string;
  family: VideoFamily;
  /** Coded size: the picture as stored, before any rotation. */
  width: number;
  height: number;
  /** How the file says to show it: clockwise rotation, and whether it is mirrored. */
  rotation: Rotation;
  mirrored: boolean;
  /** The track's transformation matrix as nine numbers (a b u c d v x y w), or null outside MP4. */
  matrix: number[] | null;
  frameRate: number | null;
  /** Bits per second, from the index, when known. */
  bitRate: number | null;
  frameCount: number | null;
  /** Presentation times (seconds) of the keyframes, sorted. Empty unless the index was read. */
  keyframes: number[];
  colorSpace: ColorSpace | null;
};

export type AudioTrackFacts = {
  codec: string;
  family: AudioFamily;
  sampleRate: number;
  channels: number;
  bitRate: number | null;
};

/** What the planner needs to know about a file. Plain data: it crosses to and from workers. */
export type SourceFacts = {
  /** Container as named by its first bytes (`mp4`, `mov`, `webm`…), or 'unknown'. */
  container: string;
  /** The MP4/MOV sample tables were read: lossless operations and the fast decode path are open. */
  demuxed: boolean;
  /** Why they were not, when they were not. */
  notDemuxed: 'not-mp4' | 'fragmented' | null;
  /** Seconds, or null when the file does not say. */
  duration: number | null;
  size: number;
  video: VideoTrackFacts | null;
  audio: AudioTrackFacts | null;
};

export type Rect = { x: number; y: number; width: number; height: number };

/** What to do to a video. Every field has a neutral default (`makeRequest`). */
export type JobRequest = {
  /** Seconds into the video. */
  start: number;
  /** Seconds, or null for the end. */
  end: number | null;
  /** 'fast' moves the start back to a keyframe so nothing is re-encoded; 'exact' cuts at the frame. */
  cut: 'fast' | 'exact';
  audio: 'keep' | 'drop';
  /** Clockwise, added to the rotation the file already has. */
  rotate: Rotation;
  flip: Flip;
  /** Write the rotation into the pixels instead of the file's rotation setting (re-encodes). */
  bakeRotation: boolean;
  /** Final picture size (after rotation), or null to keep it. */
  size: { width: number; height: number } | null;
  /** Part of the picture to keep, in the coordinates of the picture as shown before `rotate`. */
  crop: Rect | null;
  /** Output frames per second, or null to keep every frame and its timing. */
  frameRate: number | null;
  /** Video bits per second, or null to choose from the source. */
  videoBitrate: number | null;
  /** Playback speed factor: 2 plays twice as fast. */
  speed: number;
  /**
   * What a speed change does to the sound: keep its pitch (time-stretched), or let the pitch rise
   * and fall with the speed, like a tape played fast or slow. Drop it with `audio: 'drop'`.
   */
  speedAudio: 'keep-pitch' | 'change-pitch';
  container: 'auto' | OutputContainer;
  /**
   * The video encoder to use, or 'auto' (H.264 for MP4, else VP9, else VP8). A named codec sets
   * the container (H.264: MP4; VP9 and VP8: WebM), forces re-encoding when the source's picture
   * is in another codec, and fails in plain words when this browser has no such encoder.
   */
  videoCodec: 'auto' | VideoEncodeCodec;
  /** Re-encode the picture even when it could be copied untouched. */
  reencode: boolean;
  /**
   * How many times the clip is played, one after another (default 1). Copied without decoding
   * where the clip is copied; re-encoded once and written again otherwise. See `repeat.ts`.
   */
  repeat?: number;
  /** Play the clip forwards, then backwards (default false). Re-encodes; see `reverse.ts`. */
  boomerang?: boolean;
  /** Decibels added to the sound (default 0), which is then re-encoded. See `gain.ts`. */
  audioGain?: number;
  /**
   * With a boost, hold it to what fits below `GAIN_CEILING_DB` without clipping (default true).
   * Off, the whole boost is applied and the samples pushed past full scale are counted.
   */
  gainGuard?: boolean;
  /** Images drawn over the picture between two times (default none). Re-encodes. */
  overlays?: VideoOverlay[];
};

/**
 * An image composited over every output frame whose time falls in `[start, end)` (seconds of one
 * pass of the output), at `x, y, width, height` in output pixels: after rotation, crop and scaling.
 */
export type VideoOverlay = {
  start: number;
  end: number;
  x: number;
  y: number;
  width: number;
  height: number;
  image: ImageBitmap;
};

/** What a job measured while it ran, for a tool to word. */
export type JobReport = {
  audio?: {
    /** The boost asked for and the one applied (lower when the clipping guard held it back). */
    requestedDb: number;
    appliedDb: number;
    limited: boolean;
    /** Loudest sample before the gain, in dB below full scale; null for silence. */
    peakDb: number | null;
    /** Samples pushed past full scale, then clipped (only with the guard off). */
    clippedSamples: number;
  };
};

/** What this browser can do for a given file and output size, found by asking it. */
export type Capabilities = {
  /** VideoEncoder and VideoDecoder exist. */
  webCodecs: boolean;
  /** VideoDecoder accepts the source's video configuration. */
  decodeVideo: boolean;
  /** AudioDecoder accepts the source's audio configuration. */
  decodeAudio: boolean;
  /** A <video> element can play the file (the slower fallback source). */
  playsInElement: boolean;
  /** Video encoders that accepted the job's settings and encoded a few test frames that decoded back. */
  encodeVideo: Partial<Record<VideoEncodeCodec, { codec: string; hardware: boolean }>>;
  /**
   * A video encoder accepted the settings but failed the short test encode (an error, missing
   * frames, or no answer): the browser has WebCodecs, but its encoders do not work.
   */
  encoderFailedTest?: boolean;
  /** Audio encoders, each at the sample rate and channel count it accepted. */
  encodeAudio: Partial<
    Record<AudioEncodeCodec, { codec: string; sampleRate: number; channels: number }>
  >;
};

/** How to turn each decoded frame into an output frame. Sizes in pixels. */
export type FrameTransform = {
  /** Source rectangle, in coded pixels. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Size the source rectangle is drawn at, before rotation. */
  dw: number;
  dh: number;
  /** Canvas transform (a, b, c, d, e, f) applied while drawing. */
  matrix: [number, number, number, number, number, number];
  width: number;
  height: number;
};

export type VideoPlan =
  | { mode: 'copy'; matrix: number[] }
  | {
      mode: 'encode';
      codec: VideoEncodeCodec;
      codecString: string;
      width: number;
      height: number;
      bitrate: number;
      /** Fixed output rate, or null to keep each frame's own timestamp. */
      frameRate: number | null;
      /** Rate hint for the encoder. */
      nominalRate: number;
      keyframeInterval: number;
      hardware: boolean;
      /** Null when frames go to the encoder as decoded. */
      transform: FrameTransform | null;
      /** Rotation written to the output's rotation setting (MP4 only). */
      rotation: Rotation;
      /** Images composited on the frames, present only when asked for. */
      overlays?: VideoOverlay[];
    };

export type AudioPlan =
  | { mode: 'copy' }
  | {
      mode: 'encode';
      codec: AudioEncodeCodec;
      codecString: string;
      sampleRate: number;
      channels: number;
      bitrate: number;
      /** Tempo factor applied before encoding. */
      tempo: number;
      /** How the tempo is applied: pitch kept (time-stretch, the default) or changed (resampled). */
      pitch?: 'keep' | 'change';
      /**
       * Where the sound comes from: the file's packets through AudioDecoder, or samples the
       * browser decoded on the page (`decodeAudioData`), for browsers without AudioDecoder.
       */
      from: 'samples' | 'pcm';
      /** A change of level in decibels, present only when asked for (see `gain.ts`). */
      gain?: { db: number; guard: boolean };
    }
  | { mode: 'drop'; why: 'asked' | 'none' | 'cannot-encode' };

/** Facts behind a plan, for a tool to word as it likes. */
export type PlanNote =
  | 'copy'
  | 'start-on-keyframe'
  | 'start-moved'
  | 'exact-cut'
  | 'flip'
  | 'bake'
  | 'resize'
  | 'retime'
  | 'not-mp4'
  | 'fragmented'
  | 'codec-not-copyable'
  | 'audio-copied'
  | 'audio-reencoded'
  | 'audio-dropped'
  | 'audio-not-encodable'
  | 'webm-output'
  | 'slow-source'
  | 'rotation-setting'
  /** A frame rate was asked for that is not lower than the source's, so every frame is kept. */
  | 'frame-rate-kept'
  /** A speed-up would pass `MAX_OUTPUT_RATE` frames a second, so frames are dropped to it. */
  | 'frame-rate-capped'
  /** The clip is played `repeat` times. */
  | 'repeat'
  /** The clip plays forwards, then backwards. */
  | 'boomerang'
  /** A boomerang's picture was made smaller to fit `BOOMERANG_MAX_SIDE`. */
  | 'boomerang-scaled'
  /** A boomerang's sound is played backwards too. */
  | 'audio-reversed'
  /** The sound's level is changed (`audioGain`). */
  | 'audio-gain'
  /** There is no AAC encoder here, so changed sound goes into the MP4 as Opus. */
  | 'audio-opus-in-mp4'
  /** Images are drawn over the picture. */
  | 'overlays';

export type Plan = {
  container: OutputContainer;
  mime: string;
  extension: OutputContainer;
  /** Where frames come from: the file's own samples, or a playing <video> element. */
  source: 'samples' | 'element';
  video: VideoPlan;
  audio: AudioPlan;
  /** Part of the source used, in seconds; `start` may be earlier than asked (a keyframe). */
  start: number;
  end: number;
  requestedStart: number;
  /** Nothing is decoded or encoded: the result has exactly the source's quality. */
  lossless: boolean;
  outputDuration: number;
  estimatedBytes: number;
  notes: PlanNote[];
  /**
   * Present for a repeat or a boomerang: `count` units, each one pass forwards (`pass` seconds of
   * output) and, for a boomerang, back again. `outputDuration` is then the whole (an estimate for a
   * boomerang and for a copied repeat: the runner times them from the file's own frames).
   */
  repeat?: { count: number; boomerang: boolean; pass: number };
};

export type Progress = (fraction: number) => void;
