# media-container

Reads the structure of a video (or audio) file without loading it: duration, tracks, codecs,
frame counts, bit rates, tags and any recorded location. Original code, no library, no decoding.

```ts
import { readMediaFile, presentedSize, playbackType } from '@/engines/media-container';

const info = await readMediaFile(file, { signal }); // MediaInfo; throws ToolError
const video = info.tracks.find((t) => t.kind === 'video');
const shown = video ? presentedSize(video) : null; // rotation applied
const type = playbackType(info); // 'video/mp4; codecs="avc1.640028, mp4a.40.2"' for canPlayType
```

## Reading

- `readMediaContainer(source, { signal })` over a `ByteSource = { size, read(offset, length) }`.
  `readMediaFile(blob)` wraps a File with `blobSource` (each read is a `Blob.slice`);
  `bytesSource(bytes)` wraps a byte array (tests).
- Only what is needed is read: the top-level boxes of an MP4 are walked with 16-byte reads, so a
  `moov` at the end of a 4 GB file costs one read of the `moov`, never the `mdat`. Matroska is
  walked until the first Cluster; Info, Tracks and Tags after it are found through the SeekHead.
- `sniffContainer(head)` names the container from its first bytes.

| Container                             | Read                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP4, MOV, M4V, M4A, 3GP (ISO BMFF)    | `ftyp` brands; `mvhd` timescale, duration, creation and modification time (1904 epoch, 0 = not set); per track `tkhd` (id, enabled, display size, rotation and mirroring from the matrix), `mdhd` (timescale, duration, language), `hdlr`, the first `stsd` entry, `stts` and `stsz`/`stz2` totals; `mvex`/`mehd`; `udta` and `meta` tags.                                    |
| WebM, MKV (Matroska)                  | EBML DocType; Segment Info (timestamp scale, duration, date, title, muxing and writing app); Tracks (number, type, codec id and private data, name, language, default flag, default duration, pixel and display size, HDR transfer, sampling frequency, channels, bit depth, encryption); Tags (global ones, and per-track BPS, NUMBER_OF_FRAMES, NUMBER_OF_BYTES, DURATION). |
| AVI, MPEG-TS (and M2TS), MPEG-PS, Ogg | Signature only: `family: 'signature-only'`, no tracks.                                                                                                                                                                                                                                                                                                                        |

Codecs: H.264 (`avcC`), HEVC (`hvcC`), Dolby Vision (`dvcC`), AV1 (`av1C`), VP9 (`vpcC` or
Matroska CodecPrivate), VP8, MPEG-4 Part 2, ProRes, MJPEG, AAC and MP3 in `esds` (object type,
AudioSpecificConfig rate and channels, HE-AAC output rate), Opus, FLAC, ALAC, AC-3, E-AC-3, DTS,
PCM, AMR, timed text, WebVTT, TTML, CEA-608; Matroska ids for all of these plus Vorbis, Theora,
TrueHD, SRT, ASS, VobSub and PGS. `codec.string` is the RFC 6381 / WebCodecs string where the bytes
allow it (`avc1.640028`, `hvc1.1.6.L93.B0`, `av01.0.08M.10`, `vp09.00.31.08`, `mp4a.40.2`, `opus`).

Tags (`TagKey`): title, artist, album, comment, description, date, encoder, copyright, author,
make, model, software, creationDate (MP4 iTunes `ilst`, QuickTime `mdta` keys, QuickTime `©` text
atoms, 3GPP asset boxes; Matroska Info and Tags), muxingApp and writingApp (Matroska). Location:
`©xyz`, `com.apple.quicktime.location.ISO6709` and 3GPP `loci`, parsed with `parseIso6709`.

## Facts, not sentences

The engine returns `MediaInfo` (see `types.ts`): numbers, ids and enums. Averages are computed
from the index: `frameRate` is frames over track duration (or Matroska's DefaultDuration), `bitRate`
is indexed bytes over duration, `overallBitRate` is file size over duration. A track's `rotation`
is clockwise. `warnings` are codes for the caller to word: `fragmented` (duration and frame count
may cover only part of the file), `truncated`, `duration-missing`, `encrypted`, `damaged`,
`limit-reached`.

Thrown `ToolError`s (strings in `strings.ts`): empty file, unknown container, MP4 without `moov`,
`moov` over `MAX_MOOV_BYTES` (64 MB), damaged EBML.

## Safety

No length is trusted. Every box and element is clipped to its parent and to the file; 64-bit
sizes beyond 2^53 count as "past the end"; entry counts are capped by the bytes actually present;
box, element, track, tag and top-level counts are capped; text fields are cut to 2,000 characters
with control and bidirectional-override characters removed. Nothing recurses on nesting the file
controls, so depth cannot overflow the stack. Tests build every structure by hand
(`testing.ts`), including lying, truncated and oversized ones.

Used by `media/video-metadata`.
