import { abortError, isToolError, ToolError } from '@/lib/errors';
import { s } from './strings';

export type CaptureSource = 'microphone' | 'camera' | 'camera-and-microphone' | 'screen';

function deviceName(source: CaptureSource): string {
  switch (source) {
    case 'microphone':
      return s.microphone;
    case 'camera':
      return s.camera;
    case 'camera-and-microphone':
      return s.cameraAndMicrophone;
    default:
      return s.screen;
  }
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    const { name } = error as { name: unknown };
    if (typeof name === 'string') return name;
  }
  return '';
}

/**
 * Turns what getUserMedia or getDisplayMedia rejected with into a message for
 * the person: each DOMException name has its own, and a refusal says how to
 * allow the device again.
 */
export function mapCaptureError(error: unknown, source: CaptureSource): ToolError {
  if (isToolError(error)) return error;
  const device = deviceName(source);
  const options = (detail: string) => ({ detail, cause: error });
  switch (errorName(error)) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return source === 'screen'
        ? new ToolError(s.screenDenied, options(s.screenDeniedHint))
        : new ToolError(s.denied(device), options(s.deniedHint(device)));
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return new ToolError(s.notFound(device), options(s.notFoundHint));
    case 'NotReadableError':
    case 'TrackStartError':
      return new ToolError(s.notReadable(device), options(s.notReadableHint));
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return new ToolError(s.overconstrained(device), options(s.overconstrainedHint));
    case 'AbortError':
      return new ToolError(s.aborted(device), options(s.abortedHint));
    case 'SecurityError':
      return new ToolError(s.blocked(device), options(s.blockedHint));
    default:
      return new ToolError(s.cannotStart(device), options(s.abortedHint));
  }
}

/** Ends every track of a stream. Safe to call more than once. */
export function stopStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

/** A live stream that can be ended once, from anywhere, and ends itself when the page is left. */
export type CaptureHandle = {
  readonly stream: MediaStream;
  readonly source: CaptureSource;
  readonly stopped: boolean;
  /** Ends every track (the camera light goes off) and forgets the page-hide hook. */
  stop(): void;
};

type MediaDevicesLike = {
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  getDisplayMedia?: (options?: DisplayMediaStreamOptions) => Promise<MediaStream>;
};

export type OpenRequest =
  | {
      source: 'microphone' | 'camera' | 'camera-and-microphone';
      constraints: MediaStreamConstraints;
    }
  | { source: 'screen'; options: DisplayMediaStreamOptions };

export type OpenDeps = {
  mediaDevices?: MediaDevicesLike;
  /** Where to listen for `pagehide`; null to skip. Defaults to `window` in a browser. */
  pageEvents?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
};

function defaultDevices(): MediaDevicesLike | undefined {
  return (globalThis as { navigator?: { mediaDevices?: MediaDevicesLike } }).navigator
    ?.mediaDevices;
}

function defaultPageEvents(): OpenDeps['pageEvents'] {
  return typeof window === 'undefined' ? null : window;
}

export function wrapStream(
  stream: MediaStream,
  source: CaptureSource,
  pageEvents: OpenDeps['pageEvents'] = defaultPageEvents(),
): CaptureHandle {
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    pageEvents?.removeEventListener('pagehide', stop);
    stopStream(stream);
  };
  pageEvents?.addEventListener('pagehide', stop);
  return {
    stream,
    source,
    get stopped() {
      return stopped;
    },
    stop,
  };
}

/**
 * Asks for a microphone, camera or screen and returns a handle on the stream.
 * Rejects with a ToolError written for the person. If `signal` is aborted
 * while the browser is still asking (the person left, or pressed Stop), the
 * stream that arrives late is ended at once and the call rejects with an
 * abort error, so no device is left running unseen.
 */
export async function openStream(
  request: OpenRequest,
  { signal, ...deps }: OpenDeps & { signal?: AbortSignal } = {},
): Promise<CaptureHandle> {
  const devices = deps.mediaDevices ?? defaultDevices();
  let stream: MediaStream;
  try {
    if (request.source === 'screen') {
      if (typeof devices?.getDisplayMedia !== 'function') {
        throw new ToolError(s.noScreenCapture, { detail: s.noScreenCaptureHint });
      }
      stream = await devices.getDisplayMedia(request.options);
    } else {
      if (typeof devices?.getUserMedia !== 'function') {
        throw new ToolError(s.noMediaDevices, { detail: s.noMediaDevicesHint });
      }
      stream = await devices.getUserMedia(request.constraints);
    }
  } catch (error) {
    throw mapCaptureError(error, request.source);
  }
  if (signal?.aborted) {
    stopStream(stream);
    throw abortError();
  }
  return wrapStream(
    stream,
    request.source,
    deps.pageEvents === undefined ? defaultPageEvents() : deps.pageEvents,
  );
}

export type DeviceKind = 'audioinput' | 'videoinput';

export type CaptureDevice = {
  id: string;
  kind: DeviceKind;
  label: string;
  /** False when the browser hid the real name (it does until permission is given). */
  named: boolean;
};

export type DeviceList = { microphones: CaptureDevice[]; cameras: CaptureDevice[] };

type DeviceInfoLike = { deviceId: string; kind: string; label: string };

/**
 * Sorts what enumerateDevices returned into microphones and cameras. Before
 * permission, browsers hide names (and sometimes ids): those get "Microphone 1"
 * and so on, and entries without an id are dropped since they cannot be chosen.
 */
export function sortDevices(infos: readonly DeviceInfoLike[]): DeviceList {
  const microphones: CaptureDevice[] = [];
  const cameras: CaptureDevice[] = [];
  const seen = new Set<string>();
  for (const info of infos) {
    if (info.kind !== 'audioinput' && info.kind !== 'videoinput') continue;
    if (!info.deviceId) continue;
    const key = `${info.kind}:${info.deviceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = info.kind === 'audioinput' ? microphones : cameras;
    const label = info.label.trim();
    list.push({
      id: info.deviceId,
      kind: info.kind,
      label:
        label ||
        (info.kind === 'audioinput'
          ? s.unnamedMicrophone(list.length + 1)
          : s.unnamedCamera(list.length + 1)),
      named: label.length > 0,
    });
  }
  return { microphones, cameras };
}

type EnumeratingDevices = {
  enumerateDevices?: () => Promise<DeviceInfoLike[]>;
  addEventListener?: (type: 'devicechange', listener: () => void) => void;
  removeEventListener?: (type: 'devicechange', listener: () => void) => void;
};

/** The microphones and cameras the browser will name. Empty lists where it cannot enumerate. */
export async function listDevices(
  mediaDevices: EnumeratingDevices | undefined = defaultDevices() as EnumeratingDevices,
): Promise<DeviceList> {
  if (typeof mediaDevices?.enumerateDevices !== 'function') return sortDevices([]);
  try {
    return sortDevices(await mediaDevices.enumerateDevices());
  } catch {
    return sortDevices([]);
  }
}

/** Calls `onChange` with a fresh list whenever a device is plugged in or removed. Returns an unsubscribe. */
export function watchDevices(
  onChange: (devices: DeviceList) => void,
  mediaDevices: EnumeratingDevices | undefined = defaultDevices() as EnumeratingDevices,
): () => void {
  if (typeof mediaDevices?.addEventListener !== 'function') return () => {};
  let active = true;
  const listener = () => {
    void listDevices(mediaDevices).then((list) => {
      if (active) onChange(list);
    });
  };
  mediaDevices.addEventListener('devicechange', listener);
  return () => {
    active = false;
    mediaDevices.removeEventListener?.('devicechange', listener);
  };
}

export type Resolution = 'best' | '1080p' | '720p' | '480p';
export type Facing = 'user' | 'environment';

const RESOLUTIONS: Record<Resolution, { width: number; height: number }> = {
  // Asking for 4K as "ideal" makes the browser pick the largest the camera has.
  best: { width: 4096, height: 2160 },
  '1080p': { width: 1920, height: 1080 },
  '720p': { width: 1280, height: 720 },
  '480p': { width: 640, height: 480 },
};

/**
 * Track constraints for a camera. A chosen device wins over a facing
 * direction; sizes are "ideal", so a camera that cannot meet them still opens.
 */
export function videoConstraints({
  resolution = '720p',
  deviceId,
  facing,
}: {
  resolution?: Resolution;
  deviceId?: string;
  facing?: Facing;
}): MediaTrackConstraints {
  const { width, height } = RESOLUTIONS[resolution];
  const constraints: MediaTrackConstraints = { width: { ideal: width }, height: { ideal: height } };
  if (deviceId) constraints.deviceId = { exact: deviceId };
  else if (facing) constraints.facingMode = { ideal: facing };
  return constraints;
}

/**
 * Track constraints for a microphone. `voice` turns on the browser's echo
 * cancellation, noise suppression and level control, which suit speech;
 * off, the sound is taken as it is, which suits music.
 */
export function audioConstraints({
  deviceId,
  voice = true,
}: {
  deviceId?: string;
  voice?: boolean;
}): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    echoCancellation: voice,
    noiseSuppression: voice,
    autoGainControl: voice,
  };
  if (deviceId) constraints.deviceId = { exact: deviceId };
  return constraints;
}
