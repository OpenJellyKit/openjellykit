/** What a container is, as far as its first bytes and brands say. */
export type ContainerKind =
  | 'mp4'
  | 'mov'
  | 'm4v'
  | 'm4a'
  | '3gp'
  | 'webm'
  | 'matroska'
  | 'avi'
  | 'mpeg-ts'
  | 'mpeg-ps'
  | 'ogg';

/** The two families whose structure is read; the rest are recognised by signature only. */
export type ContainerFamily = 'iso-bmff' | 'matroska' | 'signature-only';

export type TrackKind = 'video' | 'audio' | 'subtitle' | 'other';

/** A codec by what it is, independent of how a container spells it. */
export type CodecFamily =
  | 'h264'
  | 'hevc'
  | 'av1'
  | 'vp8'
  | 'vp9'
  | 'mpeg4'
  | 'mpeg2'
  | 'mpeg1'
  | 'h263'
  | 'prores'
  | 'mjpeg'
  | 'theora'
  | 'dolby-vision'
  | 'aac'
  | 'mp3'
  | 'mp2'
  | 'opus'
  | 'vorbis'
  | 'flac'
  | 'alac'
  | 'ac3'
  | 'eac3'
  | 'dts'
  | 'truehd'
  | 'pcm'
  | 'amr'
  | 'timed-text'
  | 'webvtt'
  | 'ttml'
  | 'srt'
  | 'ass'
  | 'cea608'
  | 'vobsub'
  | 'pgs';

export type CodecInfo = {
  /** As the file writes it: a sample entry fourcc (`avc1`) or a Matroska codec id (`V_VP9`). */
  id: string;
  family: CodecFamily | null;
  /** The RFC 6381 / WebCodecs codec string (`avc1.640028`), when the bytes give enough for one. */
  string: string | null;
  /** Codec profile number as the codec defines it (H.264 profile_idc, AAC object type…). */
  profile: number | null;
  /** Codec level number as the codec defines it (H.264 level_idc ×10, HEVC ×30, AV1 index). */
  level: number | null;
  /** The track is encrypted (`encv`/`enca`, or Matroska content encryption). */
  encrypted: boolean;
};

export type MediaTrack = {
  /** The container's own track number or id, if it has one. */
  id: number | null;
  kind: TrackKind;
  codec: CodecInfo;
  durationSeconds: number | null;
  /** ISO 639-2 code or BCP 47 tag, as stored. Null when not set or undetermined. */
  language: string | null;
  name: string | null;
  /** Default or enabled flag; null when the container does not say. */
  isDefault: boolean | null;
  /** Coded size in pixels (video). */
  width: number | null;
  height: number | null;
  /** Size the picture is meant to be shown at before rotation (aspect ratio applied). */
  displayWidth: number | null;
  displayHeight: number | null;
  /** Clockwise rotation to apply when showing the picture. */
  rotation: 0 | 90 | 180 | 270 | null;
  mirrored: boolean;
  /** Number of samples (frames, for video) in the index. */
  frameCount: number | null;
  /** Average frames per second, or the nominal rate from the container. */
  frameRate: number | null;
  /** High dynamic range transfer, when the colour information names one. */
  hdr: 'pq' | 'hlg' | null;
  channels: number | null;
  sampleRate: number | null;
  bitDepth: number | null;
  /** Bytes of media data in the index, and the average bit rate (bits per second) they give. */
  totalBytes: number | null;
  bitRate: number | null;
};

export type TagKey =
  | 'title'
  | 'artist'
  | 'album'
  | 'comment'
  | 'description'
  | 'date'
  | 'encoder'
  | 'copyright'
  | 'author'
  | 'make'
  | 'model'
  | 'software'
  | 'creationDate'
  | 'muxingApp'
  | 'writingApp';

export type MediaTag = { key: TagKey; value: string };

export type GeoLocation = {
  latitude: number;
  longitude: number;
  altitude: number | null;
  /** The text as stored in the file (ISO 6709). */
  raw: string;
};

export type MediaWarning =
  /** Fragmented MP4: the index covers only the start; duration and frame count may be partial. */
  | 'fragmented'
  /** The file ends before a structure it declares does. */
  | 'truncated'
  /** The container does not record the duration (common for recordings made in a browser). */
  | 'duration-missing'
  /** At least one track is encrypted. */
  | 'encrypted'
  /** A structure was malformed and reading stopped there. */
  | 'damaged'
  /** A safety cap on boxes, elements or entries was reached; what is shown is incomplete. */
  | 'limit-reached';

export type MediaInfo = {
  container: ContainerKind;
  family: ContainerFamily;
  /** ISO BMFF `ftyp`: major brand, minor version and compatible brands. */
  brands: { major: string; minor: number; compatible: string[] } | null;
  /** Matroska EBML DocType and its version. */
  docType: { name: string; version: number } | null;
  durationSeconds: number | null;
  /** ISO 8601, UTC. Null when not recorded (a zero time in MP4 means "not set"). */
  created: string | null;
  modified: string | null;
  fragmented: boolean;
  fileSize: number;
  /** File size over duration, in bits per second: everything, overhead included. */
  overallBitRate: number | null;
  tracks: MediaTrack[];
  tags: MediaTag[];
  location: GeoLocation | null;
  warnings: MediaWarning[];
};
