/** Writing a whole MP4 or WebM from samples already encoded. */
import {
  createSink,
  type AudioTrackSpec,
  type DecoderConfigMeta,
  type VideoTrackSpec,
} from './mux';
import type { TrackEdits } from './mp4-out';

/** A sample to write: times in seconds, `dts` defaulting to `pts`. */
export type RawSample = {
  data: Uint8Array;
  key: boolean;
  pts: number;
  dts?: number;
  duration: number;
};

/**
 * Writes an MP4 or WebM from samples already encoded (tests build fixtures with it; it is the
 * same writer the jobs use). Samples are written in decode order across the tracks.
 */
export async function writeVideoFile(input: {
  container?: 'mp4' | 'webm';
  video?: { spec: VideoTrackSpec; config: DecoderConfigMeta; samples: RawSample[] };
  audio?: { spec: AudioTrackSpec; config: DecoderConfigMeta; samples: RawSample[] };
  edits?: TrackEdits;
}): Promise<Uint8Array> {
  const sink = await createSink(
    input.container ?? 'mp4',
    input.video?.spec ?? null,
    input.audio?.spec ?? null,
  );
  const v = input.video?.samples ?? [];
  const a = input.audio?.samples ?? [];
  let i = 0;
  let j = 0;
  while (i < v.length || j < a.length) {
    const vs = v[i];
    const as = a[j];
    if (vs && (!as || (vs.dts ?? vs.pts) <= as.pts)) {
      sink.addVideo(
        vs.data,
        vs.key,
        vs.pts,
        vs.duration,
        vs.dts,
        i === 0 ? input.video?.config : undefined,
      );
      i += 1;
    } else if (as) {
      sink.addAudio(as.data, as.pts, as.duration, j === 0 ? input.audio?.config : undefined);
      j += 1;
    }
  }
  const parts = sink.finish(input.edits);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
