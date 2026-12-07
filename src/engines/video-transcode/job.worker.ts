import { blobSource } from '@/engines/media-container';
import { exposeWorker } from '@/lib/worker';
import { probeCapabilities } from './capabilities';
import {
  FIRST_SAMPLE_PROBE_BYTES,
  spliceFacts,
  type ConcatCapabilities,
  type ConcatPlan,
  type SpliceFacts,
} from './concat';
import { runConcat } from './concat-run';
import { demux } from './demux';
import { runPlan } from './job';
import { clipPoster } from './poster';
import type { PageFrame, PagePcm } from './transcode';
import type { Capabilities, JobReport, JobRequest, Plan, SourceFacts } from './types';

const api = {
  async inspect(file: Blob): Promise<SourceFacts> {
    return (await demux(blobSource(file))).facts;
  },
  /** A clip's facts and what its tables say about joining it to others. */
  async inspectClip(file: Blob): Promise<{ facts: SourceFacts; splice: SpliceFacts | null }> {
    const source = blobSource(file);
    const demuxed = await demux(source);
    const table = demuxed.video?.table;
    const first =
      table && table.count > 0
        ? await source.read(
            table.offset[0] ?? 0,
            Math.min(table.size[0] ?? 0, FIRST_SAMPLE_PROBE_BYTES),
          )
        : null;
    return { facts: demuxed.facts, splice: spliceFacts(demuxed, first) };
  },
  /** A small still of a clip's first frame, or null where it cannot be decoded here. */
  async poster(file: Blob, maxSide: number): Promise<Blob | null> {
    const source = blobSource(file);
    return clipPoster(source, await demux(source), maxSide);
  },
  /**
   * What this browser can do for a set of clips: each clip's decoders, and the encoders for the
   * output that `output` describes (its picture size and rate, its sound's rate and channels).
   */
  async concatCapabilities(
    clips: SourceFacts[],
    plays: boolean[],
    output: SourceFacts,
    request: JobRequest,
  ): Promise<ConcatCapabilities> {
    const encoders = await probeCapabilities(output, request, false);
    const each: ConcatCapabilities['clips'] = [];
    for (const [index, facts] of clips.entries()) {
      const caps = await probeCapabilities(facts, request, plays[index] ?? false);
      each.push({
        decodeVideo: caps.decodeVideo,
        decodeAudio: caps.decodeAudio,
        playsInElement: caps.playsInElement,
      });
    }
    return {
      webCodecs: encoders.webCodecs,
      encodeVideo: encoders.encodeVideo,
      ...(encoders.encoderFailedTest ? { encoderFailedTest: true } : {}),
      encodeAudio: encoders.encodeAudio,
      clips: each,
    };
  },
  /** Joins clips as `plan` says (see `runConcat`). */
  async concat(
    files: Blob[],
    plan: ConcatPlan,
    onProgress: (fraction: number, clip: number) => void,
    nextFrame: ((clip: number) => Promise<PageFrame | null>) | null,
    pcm: ((clip: number) => Promise<PagePcm | null>) | null,
  ): Promise<Blob> {
    let last = 0;
    let lastClip = -1;
    const parts = await runConcat(
      files.map((file) => blobSource(file)),
      plan,
      {
        // Progress crosses to the page at most a hundred times, and whenever the clip changes.
        onProgress: (fraction, clip) => {
          if (fraction - last >= 0.01 || fraction >= 1 || clip !== lastClip) {
            last = fraction;
            lastClip = clip;
            void onProgress(fraction, clip);
          }
        },
        nextFrame: nextFrame ?? undefined,
        pcm: pcm ?? undefined,
      },
    );
    return new Blob(parts as BlobPart[], { type: plan.mime });
  },
  capabilities(
    facts: SourceFacts,
    request: JobRequest,
    playsInElement: boolean,
  ): Promise<Capabilities> {
    return probeCapabilities(facts, request, playsInElement);
  },
  async run(
    file: Blob,
    facts: SourceFacts,
    plan: Plan,
    onProgress: (fraction: number) => void,
    nextFrame: (() => Promise<PageFrame | null>) | null,
    pcm: PagePcm | null,
    onReport: ((report: JobReport) => void) | null = null,
  ): Promise<Blob> {
    const source = blobSource(file);
    const needsSamples =
      plan.source === 'samples' ||
      plan.video.mode === 'copy' ||
      plan.audio.mode === 'copy' ||
      (plan.audio.mode === 'encode' && plan.audio.from === 'samples');
    const demuxed = needsSamples && facts.demuxed ? await demux(source) : null;
    let last = 0;
    // A report crosses to the page on a channel of its own, which can be overtaken by the result:
    // the job returns only once the page has it.
    const reported: Promise<unknown>[] = [];
    const parts = await runPlan(source, facts, demuxed, plan, {
      // Progress crosses to the page at most a hundred times.
      onProgress: (fraction) => {
        if (fraction - last >= 0.01 || fraction >= 1) {
          last = fraction;
          void onProgress(fraction);
        }
      },
      nextFrame: nextFrame ?? undefined,
      pcm,
      ...(onReport
        ? { onReport: (report: JobReport) => void reported.push(Promise.resolve(onReport(report))) }
        : {}),
    });
    await Promise.all(reported);
    return new Blob(parts as BlobPart[], { type: plan.mime });
  },
};

export type TranscodeWorkerApi = typeof api;
exposeWorker(api);
