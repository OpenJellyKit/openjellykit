import { exposeWorker, transfer } from '@/lib/worker';
import type { AudioData } from './dsp';
import type { Transition } from './join';
import { render, renderJoin, type AudioOp, type RenderResult, type WavOutput } from './pipeline';

const api = {
  render(audio: AudioData, ops: AudioOp[], output: WavOutput): RenderResult {
    const result = render(audio, ops, output);
    return transfer(result, [result.wav.buffer as ArrayBuffer]);
  },
  join(clips: AudioData[], transition: Transition, output: WavOutput): RenderResult {
    const result = renderJoin(clips, transition, output);
    return transfer(result, [result.wav.buffer as ArrayBuffer]);
  },
};

export type AudioWorkerApi = typeof api;
exposeWorker(api);
