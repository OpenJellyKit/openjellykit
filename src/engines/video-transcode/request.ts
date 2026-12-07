import type { Capabilities, JobRequest } from './types';

/** A browser that can do nothing but copy: plans that need no codec work with it. */
export const NO_CAPABILITIES: Capabilities = {
  webCodecs: false,
  decodeVideo: false,
  decodeAudio: false,
  playsInElement: false,
  encodeVideo: {},
  encodeAudio: {},
};

export const DEFAULT_REQUEST: JobRequest = {
  start: 0,
  end: null,
  cut: 'exact',
  audio: 'keep',
  rotate: 0,
  flip: 'none',
  bakeRotation: false,
  size: null,
  crop: null,
  frameRate: null,
  videoBitrate: null,
  speed: 1,
  speedAudio: 'keep-pitch',
  container: 'auto',
  videoCodec: 'auto',
  reencode: false,
};

export function makeRequest(changes: Partial<JobRequest> = {}): JobRequest {
  return { ...DEFAULT_REQUEST, ...changes };
}
