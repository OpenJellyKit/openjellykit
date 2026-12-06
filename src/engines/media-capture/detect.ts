import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** What this browser offers a page for capture. Hardware is not known until a stream is asked for. */
export type CaptureSupport = {
  /** The page is in a secure context; without one browsers hide every capture API. */
  secure: boolean;
  /** `getUserMedia` exists, so a microphone or camera can be asked for. */
  userMedia: boolean;
  /** `getDisplayMedia` exists. False on iPhone, iPad and Android browsers. */
  screen: boolean;
  /** `MediaRecorder` exists. */
  recording: boolean;
  /** An AudioContext exists, for the level meter and mixing. */
  webAudio: boolean;
};

/** The parts of the browser detectCapture reads; tests pass a plain object. */
export type CaptureEnvironment = {
  isSecureContext?: boolean;
  navigator?: { mediaDevices?: { getUserMedia?: unknown; getDisplayMedia?: unknown } };
  MediaRecorder?: unknown;
  AudioContext?: unknown;
  webkitAudioContext?: unknown;
};

function browserEnvironment(): CaptureEnvironment {
  return globalThis as unknown as CaptureEnvironment;
}

export function detectCapture(env: CaptureEnvironment = browserEnvironment()): CaptureSupport {
  const devices = env.navigator?.mediaDevices;
  return {
    // Older engines lack the flag; treat its absence as secure and let the
    // missing APIs speak for themselves.
    secure: env.isSecureContext !== false,
    userMedia: typeof devices?.getUserMedia === 'function',
    screen: typeof devices?.getDisplayMedia === 'function',
    recording: typeof env.MediaRecorder === 'function',
    webAudio:
      typeof env.AudioContext === 'function' || typeof env.webkitAudioContext === 'function',
  };
}

export type CaptureNeeds = { userMedia?: boolean; screen?: boolean; recording?: boolean };

/**
 * The first reason this browser cannot do what a tool needs, as the error to
 * show in place of its controls, or null when it can.
 */
export function captureProblem(support: CaptureSupport, needs: CaptureNeeds): ToolError | null {
  if ((needs.userMedia || needs.screen) && !support.secure) {
    return new ToolError(s.notSecure, { detail: s.notSecureHint });
  }
  if (needs.screen && !support.screen) {
    return new ToolError(s.noScreenCapture, { detail: s.noScreenCaptureHint });
  }
  if (needs.userMedia && !support.userMedia) {
    return new ToolError(s.noMediaDevices, { detail: s.noMediaDevicesHint });
  }
  if (needs.recording && !support.recording) {
    return new ToolError(s.noRecorder, { detail: s.noRecorderHint });
  }
  return null;
}
