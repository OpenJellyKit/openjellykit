import { bytesToBlob } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import { checkBudget } from './budget';
import { decodeAudio, probeDuration } from './decode';
import { frameCount, type AudioData } from './dsp';
import type { Transition } from './join';
import type { AudioOp, RenderReport, WavOutput } from './pipeline';
import type { AudioWorkerApi } from './process.worker';

const worker = createWorkerClient<AudioWorkerApi>(
  () => new Worker(new URL('./process.worker.ts', import.meta.url), { type: 'module' }),
);

/** Runs `render` in a worker. The channels are handed over, so `audio` is unusable afterwards. */
export async function renderInWorker(
  audio: AudioData,
  ops: AudioOp[],
  output: WavOutput,
  signal?: AbortSignal,
): Promise<{ wav: Uint8Array; report: RenderReport }> {
  const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
  return worker.run((api) => api.render(transfer(audio, buffers), ops, output), signal);
}

export type ProcessStage = 'decoding' | 'processing';

export type ProcessContext = {
  signal?: AbortSignal;
  /** Called as each stage starts, for a progress label. */
  onStage?: (stage: ProcessStage) => void;
};

/**
 * Decodes a file, applies the steps in a worker and returns the WAV as a Blob
 * along with the facts about it. Cancelling the signal stops the worker.
 */
export async function processAudioFile(
  file: Blob & { type: string },
  ops: AudioOp[],
  output: WavOutput,
  { signal, onStage }: ProcessContext = {},
): Promise<{ blob: Blob; report: RenderReport }> {
  onStage?.('decoding');
  const expectedSeconds = await probeDuration(file);
  signal?.throwIfAborted();
  const audio = await decodeAudio(file, { sampleRate: output.sampleRate, expectedSeconds, signal });
  onStage?.('processing');
  const { wav, report } = await renderInWorker(audio, ops, output, signal);
  return { blob: bytesToBlob(wav, 'audio/wav'), report };
}

/** Runs `renderJoin` in a worker. The clips' channels are handed over. */
export async function joinInWorker(
  clips: AudioData[],
  transition: Transition,
  output: WavOutput,
  signal?: AbortSignal,
): Promise<{ wav: Uint8Array; report: RenderReport }> {
  const buffers = clips.flatMap((clip) =>
    clip.channels.map((channel) => channel.buffer as ArrayBuffer),
  );
  return worker.run((api) => api.join(transfer(clips, buffers), transition, output), signal);
}

export type JoinContext = ProcessContext & {
  /** Called before each file is decoded, counting from 0. */
  onFile?: (index: number, count: number) => void;
};

/**
 * Decodes the files one after another, refusing a set whose decoded audio
 * together exceeds the budget, then joins them in a worker in the order given.
 */
export async function joinAudioFiles(
  files: readonly (Blob & { type: string })[],
  transition: Transition,
  output: WavOutput,
  { signal, onStage, onFile }: JoinContext = {},
): Promise<{ blob: Blob; report: RenderReport }> {
  onStage?.('decoding');
  const clips: AudioData[] = [];
  let samples = 0;
  for (const [index, file] of files.entries()) {
    onFile?.(index, files.length);
    const expectedSeconds = await probeDuration(file);
    signal?.throwIfAborted();
    const clip = await decodeAudio(file, { expectedSeconds, signal });
    samples += frameCount(clip) * clip.channels.length;
    checkBudget(samples);
    clips.push(clip);
  }
  onStage?.('processing');
  const { wav, report } = await joinInWorker(clips, transition, output, signal);
  return { blob: bytesToBlob(wav, 'audio/wav'), report };
}
