import type { ProbeAnswers, ProbeCandidates } from './probe-plan';

/**
 * Asks this browser about each candidate. It uses nothing from outside itself, so a browser test
 * can hand it to `page.evaluate` and get the very answers the tool gets.
 */
export async function askEncodersInPage(candidates: ProbeCandidates): Promise<ProbeAnswers> {
  const yes = async (check: () => Promise<{ supported?: boolean }>) => {
    try {
      return (await check()).supported === true;
    } catch {
      return false;
    }
  };
  const canVideo = typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';
  const video: boolean[] = [];
  for (const { config } of candidates.video) {
    video.push(canVideo ? await yes(() => VideoEncoder.isConfigSupported(config)) : false);
  }
  const canAudio = typeof AudioEncoder === 'function' && typeof AudioData === 'function';
  const audio: boolean[] = [];
  for (const { config } of candidates.audio) {
    audio.push(canAudio ? await yes(() => AudioEncoder.isConfigSupported(config)) : false);
  }
  const canvasRecorder =
    typeof document !== 'undefined' &&
    typeof MediaRecorder === 'function' &&
    typeof document.createElement('canvas').captureStream === 'function';
  const Context =
    typeof AudioContext === 'function'
      ? AudioContext
      : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const audioStream =
    typeof Context === 'function' && 'createMediaStreamDestination' in Context.prototype;
  const accepts = (type: string) => {
    try {
      return canvasRecorder && MediaRecorder.isTypeSupported(type);
    } catch {
      return false;
    }
  };
  return {
    video,
    audio,
    canvasRecorder,
    audioStream,
    recorder: {
      silent: candidates.recorder.silent.map(accepts),
      withSound: candidates.recorder.withSound.map(accepts),
    },
  };
}
