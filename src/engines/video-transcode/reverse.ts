/**
 * A boomerang's backward pass: the frames of the clip in reverse order, after the forward pass.
 * Encoders take frames in the order they are shown, so the clip is decoded again one group of
 * pictures at a time from its end (each group starts on a keyframe and decodes on its own), the
 * group's frames are drawn to output size and held, then encoded last first. Only one group is
 * held at a time: the planner refuses a clip whose groups would not fit `BOOMERANG_FRAME_BUDGET`.
 * Browser only (WebCodecs); loaded with the re-encoding code.
 */
import type { ByteSource } from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import type { TrackSamples } from './demux';
import { SampleReader } from './mux';
import type { PassShape } from './repeat';
import { s } from './strings';
import { presentationTime, sampleDuration, TIME_EPSILON } from './timeline';
import { MAX_QUEUE, release, waitForQueue, type PassTools } from './transcode';
import type { SampleTable, SourceFacts } from './types';

/** Groups of pictures as decode-order index ranges, each starting on a keyframe. */
export function pictureGroups(table: SampleTable): { first: number; last: number }[] {
  const groups: { first: number; last: number }[] = [];
  for (let i = 0; i < table.count; i += 1) {
    if (table.sync[i] || groups.length === 0) groups.push({ first: i, last: i });
    else {
      const group = groups[groups.length - 1];
      if (group) group.last = i;
    }
  }
  return groups;
}

/**
 * The frames a backward pass shows, by group (last group first), each with its source time and
 * duration and the output time it is shown at: the backward pass starts at `pass` seconds and
 * plays the frames shown wholly inside `[from, to)` from the latest to the earliest.
 */
export function backwardFrames(
  table: SampleTable,
  backward: { from: number; to: number },
  pass: number,
): { first: number; last: number; frames: Map<number, { time: number; duration: number }> }[] {
  const out = [];
  for (const group of pictureGroups(table).reverse()) {
    const frames = new Map<number, { time: number; duration: number }>();
    for (let i = group.first; i <= group.last; i += 1) {
      const t = presentationTime(table, i);
      const d = sampleDuration(table, i);
      if (t >= backward.from - TIME_EPSILON && t + d <= backward.to + TIME_EPSILON) {
        frames.set(Math.round(t * 1e6), { time: pass + (backward.to - (t + d)), duration: d });
      }
    }
    if (frames.size > 0) out.push({ ...group, frames });
  }
  return out;
}

/** The backward pass for `encodeVideo`'s `more`, for the clip of `plan` laid out by `shape`. */
export function backwardPass(
  source: ByteSource,
  track: TrackSamples,
  facts: SourceFacts,
  shape: PassShape,
  onProgress: (fraction: number) => void,
): (tools: PassTools) => Promise<void> {
  return async (tools) => {
    if (!shape.backward) return;
    const table = track.table;
    const groups = backwardFrames(table, shape.backward, shape.pass);
    const reader = new SampleReader(source);
    let held: { frame: VideoFrame; time: number; duration: number }[] = [];
    let wanted = new Map<number, { time: number; duration: number }>();
    let failure: unknown = null;
    const stop = new AbortController();
    const recordFailure = (error: unknown) => {
      if (failure === null) failure = error;
      if (!stop.signal.aborted) stop.abort(error);
    };
    const onExternalAbort = () => {
      if (!stop.signal.aborted) stop.abort(tools.signal?.reason ?? tools.failed());
    };
    if (tools.signal?.aborted) onExternalAbort();
    else tools.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const stopped = () => {
      const external = tools.failed();
      if (external) {
        if (!stop.signal.aborted) stop.abort(external);
        return external;
      }
      return failure;
    };
    const decoder = new VideoDecoder({
      output: (frame) => {
        try {
          const want = wanted.get(frame.timestamp);
          if (want && !stopped()) {
            held.push({
              frame: tools.paint(frame, want.time, want.duration),
              time: want.time,
              duration: want.duration,
            });
          }
        } catch (error) {
          recordFailure(error);
        } finally {
          frame.close();
        }
      },
      error: (error) => {
        recordFailure(error);
      },
    });
    try {
      decoder.configure({
        codec: track.codec,
        codedWidth: facts.video?.width ?? 0,
        codedHeight: facts.video?.height ?? 0,
        ...(track.description ? { description: track.description } : {}),
      });
      for (let g = 0; g < groups.length; g += 1) {
        const group = groups[g];
        if (!group) continue;
        wanted = group.frames;
        for (let i = group.first; i <= group.last; i += 1) {
          try {
            await waitForQueue(decoder, MAX_QUEUE, stopped, stop.signal);
          } catch (error) {
            if (!tools.failed()) recordFailure(error);
            break;
          }
          if (stopped()) break;
          const data = await reader.read(table.offset[i] ?? 0, table.size[i] ?? 0);
          decoder.decode(
            new EncodedVideoChunk({
              type: table.sync[i] ? 'key' : 'delta',
              timestamp: Math.round(presentationTime(table, i) * 1e6),
              duration: Math.round(sampleDuration(table, i) * 1e6),
              data,
            }),
          );
        }
        if (!stopped()) await decoder.flush();
        const frames = held.sort((a, b) => a.time - b.time);
        held = [];
        let index = 0;
        try {
          for (; index < frames.length; index += 1) {
            const item = frames[index];
            if (!item) continue;
            if (stopped()) break;
            await tools.put(item.frame, item.time, item.duration);
          }
        } finally {
          for (let rest = index; rest < frames.length; rest += 1) {
            frames[rest]?.frame.close();
          }
        }
        if (stopped()) break;
        onProgress((g + 1) / groups.length);
      }
    } catch (error) {
      recordFailure(error);
    } finally {
      tools.signal?.removeEventListener('abort', onExternalAbort);
      for (const item of held) item.frame.close();
      release(decoder);
    }
    if (failure) {
      if (failure instanceof ToolError) throw failure;
      throw new ToolError(s.decodeFailed, { detail: s.decodeFailedDetail, cause: failure });
    }
  };
}
