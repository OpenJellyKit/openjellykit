import { blobSource } from '@/engines/media-container';
import { exposeWorker } from '@/lib/worker';
import { probeCapabilities } from './capabilities';
import { demux } from './demux';
import { runPlan } from './job';
import type { PageFrame, PagePcm } from './transcode';
import type { Capabilities, JobReport, JobRequest, Plan, SourceFacts } from './types';

const api = {
  async inspect(file: Blob): Promise<SourceFacts> {
    return (await demux(blobSource(file))).facts;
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
