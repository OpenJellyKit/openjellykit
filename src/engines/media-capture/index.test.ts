import { describe, expect, it, vi } from 'vitest';
import { isAbortError, ToolError } from '@/lib/errors';
import {
  AUDIO_CANDIDATES,
  ElapsedClock,
  NO_SOUND_MS,
  NO_SOUND_NOTICE,
  SILENCE_DB,
  SilenceWatch,
  SILENT_VIDEO_CANDIDATES,
  STOP_GRACE_MS,
  VIDEO_CANDIDATES,
  audioConstraints,
  blobTypeFor,
  bytesToSamples,
  captureFileName,
  captureProblem,
  containerOf,
  createAudioTap,
  createLevelMeter,
  createRecorder,
  detectCapture,
  extensionFor,
  fitFrame,
  listDevices,
  mapCaptureError,
  meterFraction,
  openStream,
  peakOf,
  pickRecordingFormat,
  rmsOf,
  settleFormat,
  sniffContainer,
  sortDevices,
  stopStream,
  toDbfs,
  videoConstraints,
  watchDevices,
  type MediaRecorderLike,
} from './index';

// ---------------------------------------------------------------- fakes

class FakeTrack extends EventTarget {
  stopped = false;
  constructor(readonly kind: 'audio' | 'video') {
    super();
  }
  stop() {
    this.stopped = true;
  }
  /** What the browser does when the person presses "Stop sharing". */
  endByItself() {
    this.stopped = true;
    this.dispatchEvent(new Event('ended'));
  }
}

function fakeStream(...kinds: Array<'audio' | 'video'>) {
  const tracks = kinds.map((kind) => new FakeTrack(kind));
  const stream = {
    getTracks: () => tracks,
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
  };
  return { stream: stream as unknown as MediaStream, tracks };
}

class FakeRecorder implements MediaRecorderLike {
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  timeslice: number | undefined;
  constructor(
    readonly mimeType: string,
    readonly options: MediaRecorderOptions,
  ) {}
  start(timeslice?: number) {
    this.timeslice = timeslice;
    this.state = 'recording';
  }
  pause() {
    this.state = 'paused';
  }
  resume() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    // Browsers hand over the last data, then fire stop, asynchronously.
    queueMicrotask(() => this.onstop?.());
  }
  emit(bytes: Uint8Array | string) {
    this.ondataavailable?.({ data: new Blob([bytes as BlobPart]) });
  }
}

const WEBM_HEAD = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
const MP4_HEAD = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
const OGG_HEAD = new TextEncoder().encode('OggS\0\x02');

function setup(
  options: Partial<Parameters<typeof createRecorder>[1]> = {},
  mime = 'audio/webm;codecs=opus',
) {
  let clock = 0;
  let tick: (() => void) | null = null;
  const { stream, tracks } = fakeStream('audio');
  let fake: FakeRecorder | undefined;
  const controller = createRecorder(stream, {
    kind: 'audio',
    now: () => clock,
    timers: {
      setInterval: (callback) => {
        tick = callback;
        return 1;
      },
      clearInterval: () => {
        tick = null;
      },
    },
    createRecorder: (_stream, recorderOptions) => {
      fake = new FakeRecorder(mime, recorderOptions);
      return fake;
    },
    ...options,
  });
  return {
    controller,
    tracks,
    get fake() {
      if (!fake) throw new Error('no recorder');
      return fake;
    },
    advance(ms: number) {
      clock += ms;
      tick?.();
    },
    get ticking() {
      return tick !== null;
    },
  };
}

// ---------------------------------------------------------------- detection

describe('detectCapture', () => {
  it('reads a desktop browser with everything', () => {
    const support = detectCapture({
      isSecureContext: true,
      navigator: { mediaDevices: { getUserMedia: () => {}, getDisplayMedia: () => {} } },
      MediaRecorder: class {},
      AudioContext: class {},
    });
    expect(support).toEqual({
      secure: true,
      userMedia: true,
      screen: true,
      recording: true,
      webAudio: true,
    });
    expect(captureProblem(support, { userMedia: true, screen: true, recording: true })).toBeNull();
  });

  it('reads a phone browser: camera yes, screen no, in words', () => {
    const support = detectCapture({
      isSecureContext: true,
      navigator: { mediaDevices: { getUserMedia: () => {} } },
      MediaRecorder: class {},
      webkitAudioContext: class {},
    });
    expect(support.screen).toBe(false);
    expect(support.webAudio).toBe(true);
    expect(captureProblem(support, { userMedia: true, recording: true })).toBeNull();
    const problem = captureProblem(support, { screen: true, recording: true });
    expect(problem?.message).toBe('This browser cannot record the screen.');
    expect(problem?.detail).toMatch(/Phones and tablets/);
  });

  it('explains an insecure page before anything else', () => {
    const support = detectCapture({ isSecureContext: false, navigator: {} });
    expect(captureProblem(support, { userMedia: true })?.message).toMatch(/secure \(https\)/);
    expect(captureProblem(support, { recording: true })?.message).toMatch(/cannot record audio/);
  });

  it('reports a browser with no capture at all', () => {
    const support = detectCapture({});
    expect(support).toEqual({
      secure: true,
      userMedia: false,
      screen: false,
      recording: false,
      webAudio: false,
    });
    expect(captureProblem(support, { userMedia: true })?.message).toBe(
      'This browser does not let web pages use a microphone or camera.',
    );
  });

  it('reads the real environment without throwing', () => {
    expect(() => detectCapture()).not.toThrow();
  });
});

// ---------------------------------------------------------------- formats

const CHROMIUM = new Set([
  'audio/webm;codecs=opus',
  'audio/webm',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]);
const FIREFOX = new Set([
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]);
const SAFARI = new Set([
  'audio/mp4',
  'audio/mp4;codecs=mp4a.40.2',
  'video/mp4',
  'video/mp4;codecs=avc1',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
]);

describe('pickRecordingFormat', () => {
  it('chooses WebM/Opus in Chromium', () => {
    expect(pickRecordingFormat('audio', (t) => CHROMIUM.has(t))).toEqual({
      mimeType: 'audio/webm;codecs=opus',
      container: 'webm',
    });
    expect(pickRecordingFormat('video', (t) => CHROMIUM.has(t))).toEqual({
      mimeType: 'video/webm;codecs=vp9,opus',
      container: 'webm',
    });
  });

  it('chooses WebM in Firefox, falling back to VP8', () => {
    expect(pickRecordingFormat('audio', (t) => FIREFOX.has(t))?.mimeType).toBe(
      'audio/webm;codecs=opus',
    );
    expect(pickRecordingFormat('video', (t) => FIREFOX.has(t))?.mimeType).toBe(
      'video/webm;codecs=vp8,opus',
    );
  });

  it('chooses MP4/AAC in Safari', () => {
    expect(pickRecordingFormat('audio', (t) => SAFARI.has(t))).toEqual({
      mimeType: 'audio/mp4;codecs=mp4a.40.2',
      container: 'mp4',
    });
    expect(pickRecordingFormat('video', (t) => SAFARI.has(t))).toEqual({
      mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      container: 'mp4',
    });
  });

  it('names no audio codec for video without sound', () => {
    expect(
      pickRecordingFormat('video', (t) => FIREFOX.has(t) || t === 'video/webm;codecs=vp8', {
        audio: false,
      }),
    ).toEqual({
      mimeType: 'video/webm;codecs=vp8',
      container: 'webm',
    });
    expect(pickRecordingFormat('video', (t) => SAFARI.has(t), { audio: false })?.mimeType).toBe(
      'video/mp4;codecs=avc1',
    );
    expect(pickRecordingFormat('audio', (t) => CHROMIUM.has(t), { audio: false })?.mimeType).toBe(
      'audio/webm;codecs=opus',
    );
    for (const type of SILENT_VIDEO_CANDIDATES) {
      expect(type).not.toMatch(/opus|mp4a/);
      expect(containerOf(type)).not.toBeNull();
    }
  });

  it('falls to Ogg only when nothing better is offered', () => {
    expect(pickRecordingFormat('audio', (t) => t.startsWith('audio/ogg'))?.container).toBe('ogg');
  });

  it('returns null when the browser accepts nothing, or its answer throws', () => {
    expect(pickRecordingFormat('audio', () => false)).toBeNull();
    expect(
      pickRecordingFormat('video', () => {
        throw new Error('nope');
      }),
    ).toBeNull();
  });

  it('asks in a fixed order and stops at the first yes', () => {
    const asked: string[] = [];
    pickRecordingFormat('audio', (t) => {
      asked.push(t);
      return t === 'audio/mp4';
    });
    expect(asked).toEqual(AUDIO_CANDIDATES.slice(0, 4));
    for (const type of [...AUDIO_CANDIDATES, ...VIDEO_CANDIDATES]) {
      expect(containerOf(type)).not.toBeNull();
    }
  });
});

describe('containers and names', () => {
  it('reads containers from MIME types', () => {
    expect(containerOf('audio/webm;codecs=opus')).toBe('webm');
    expect(containerOf('VIDEO/MP4; codecs="avc1"')).toBe('mp4');
    expect(containerOf('audio/x-m4a')).toBe('mp4');
    expect(containerOf('audio/ogg')).toBe('ogg');
    expect(containerOf('video/x-matroska;codecs=avc1')).toBe('matroska');
    expect(containerOf('')).toBeNull();
    expect(containerOf('audio/wav')).toBeNull();
  });

  it('sniffs containers from their first bytes', () => {
    expect(sniffContainer(WEBM_HEAD)).toBe('webm');
    expect(sniffContainer(MP4_HEAD)).toBe('mp4');
    expect(sniffContainer(OGG_HEAD)).toBe('ogg');
    const mkv = new Uint8Array(40);
    mkv.set([0x1a, 0x45, 0xdf, 0xa3]);
    mkv.set(new TextEncoder().encode('matroska'), 20);
    expect(sniffContainer(mkv)).toBe('matroska');
    expect(sniffContainer(new Uint8Array())).toBeNull();
    expect(sniffContainer(new TextEncoder().encode('RIFF....WAVE'))).toBeNull();
  });

  it('names every container honestly, and the unknown as bin', () => {
    expect(extensionFor('webm', 'audio')).toBe('webm');
    expect(extensionFor('webm', 'video')).toBe('webm');
    expect(extensionFor('mp4', 'audio')).toBe('m4a');
    expect(extensionFor('mp4', 'video')).toBe('mp4');
    expect(extensionFor('ogg', 'audio')).toBe('ogg');
    expect(extensionFor('matroska', 'video')).toBe('mkv');
    expect(extensionFor(null, 'video')).toBe('bin');
    expect(blobTypeFor('mp4', 'audio')).toBe('audio/mp4');
    expect(blobTypeFor(null, 'audio')).toBe('application/octet-stream');
  });

  it('trusts the bytes over the reported type', () => {
    expect(settleFormat(MP4_HEAD, 'video/webm;codecs=vp8', 'video')).toEqual({
      container: 'mp4',
      extension: 'mp4',
      mimeType: 'video/mp4',
    });
    expect(settleFormat(WEBM_HEAD, 'audio/webm;codecs=opus', 'audio')).toEqual({
      container: 'webm',
      extension: 'webm',
      mimeType: 'audio/webm;codecs=opus',
    });
    expect(settleFormat(new Uint8Array(), 'audio/mp4', 'audio').extension).toBe('m4a');
    expect(settleFormat(new Uint8Array([1, 2, 3]), '', 'audio')).toEqual({
      container: null,
      extension: 'bin',
      mimeType: 'application/octet-stream',
    });
  });

  it('builds a dated file name in local time', () => {
    const at = new Date(2026, 0, 5, 9, 3, 7);
    expect(captureFileName('voice', 'webm', at)).toBe('voice-2026-01-05-090307.webm');
    expect(captureFileName('écran 🎬', 'mp4', new Date(1999, 11, 31, 23, 59, 59))).toBe(
      'écran 🎬-1999-12-31-235959.mp4',
    );
  });
});

// ---------------------------------------------------------------- errors and streams

describe('mapCaptureError', () => {
  const named = (name: string) => Object.assign(new Error('raw'), { name });

  it('gives each DOMException name its own message', () => {
    const messages = [
      'NotAllowedError',
      'NotFoundError',
      'NotReadableError',
      'OverconstrainedError',
      'AbortError',
      'SecurityError',
      'Whatever',
    ].map((name) => mapCaptureError(named(name), 'camera').message);
    expect(new Set(messages).size).toBe(messages.length);
    expect(messages[0]).toBe('The browser was not allowed to use the camera.');
    expect(messages[1]).toBe('No camera was found.');
    expect(messages[2]).toMatch(/Another app or tab/);
    expect(messages[3]).toMatch(/cannot provide/);
  });

  it('says how to allow a refused device again', () => {
    const error = mapCaptureError(named('NotAllowedError'), 'microphone');
    expect(error).toBeInstanceOf(ToolError);
    expect(error.detail).toMatch(/set the microphone to Allow/);
  });

  it('treats a refused screen share as a cancelled choice', () => {
    const error = mapCaptureError(named('NotAllowedError'), 'screen');
    expect(error.message).toMatch(/Nothing is being shared/);
    expect(error.detail).toMatch(/Screen Recording permission/);
  });

  it('maps legacy Chromium names and odd values', () => {
    expect(mapCaptureError(named('PermissionDeniedError'), 'camera').message).toMatch(
      /not allowed/,
    );
    expect(mapCaptureError(named('DevicesNotFoundError'), 'microphone').message).toBe(
      'No microphone was found.',
    );
    expect(mapCaptureError('a string', 'camera-and-microphone').message).toBe(
      'The camera or microphone could not be started.',
    );
    expect(mapCaptureError(null, 'screen').message).toBe('The screen could not be started.');
    const own = new ToolError('kept');
    expect(mapCaptureError(own, 'camera')).toBe(own);
  });
});

describe('openStream', () => {
  it('opens, then stop ends every track once and drops the page-hide hook', async () => {
    const { stream, tracks } = fakeStream('audio', 'video');
    const page = new EventTarget();
    const handle = await openStream(
      { source: 'camera-and-microphone', constraints: { audio: true, video: true } },
      { mediaDevices: { getUserMedia: async () => stream }, pageEvents: page },
    );
    expect(handle.stream).toBe(stream);
    expect(handle.stopped).toBe(false);
    handle.stop();
    handle.stop();
    expect(handle.stopped).toBe(true);
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });

  it('ends every track when the page is hidden', async () => {
    const { stream, tracks } = fakeStream('video');
    const page = new EventTarget();
    const handle = await openStream(
      { source: 'camera', constraints: { video: true } },
      { mediaDevices: { getUserMedia: async () => stream }, pageEvents: page },
    );
    page.dispatchEvent(new Event('pagehide'));
    expect(handle.stopped).toBe(true);
    expect(tracks[0]?.stopped).toBe(true);
  });

  it('ends a stream that arrives after the caller gave up', async () => {
    const { stream, tracks } = fakeStream('audio');
    const controller = new AbortController();
    const pending = openStream(
      { source: 'microphone', constraints: { audio: true } },
      {
        mediaDevices: {
          getUserMedia: async () => {
            controller.abort();
            return stream;
          },
        },
        pageEvents: null,
        signal: controller.signal,
      },
    );
    await expect(pending).rejects.toSatisfy(isAbortError);
    expect(tracks[0]?.stopped).toBe(true);
  });

  it('rejects with the mapped message, and with plain words where the API is missing', async () => {
    const denied = Object.assign(new Error('x'), { name: 'NotAllowedError' });
    await expect(
      openStream(
        { source: 'microphone', constraints: { audio: true } },
        { mediaDevices: { getUserMedia: () => Promise.reject(denied) }, pageEvents: null },
      ),
    ).rejects.toThrow('The browser was not allowed to use the microphone.');
    await expect(
      openStream({ source: 'screen', options: {} }, { mediaDevices: {}, pageEvents: null }),
    ).rejects.toThrow('This browser cannot record the screen.');
    await expect(
      openStream(
        { source: 'camera', constraints: { video: true } },
        { mediaDevices: {}, pageEvents: null },
      ),
    ).rejects.toThrow('This browser does not let web pages use a microphone or camera.');
  });

  it('stopStream copes with nothing', () => {
    expect(() => stopStream(null)).not.toThrow();
    expect(() => stopStream(undefined)).not.toThrow();
  });
});

describe('devices', () => {
  it('names hidden devices, drops ones without an id and duplicates', () => {
    const list = sortDevices([
      { deviceId: 'a', kind: 'audioinput', label: '' },
      { deviceId: 'b', kind: 'audioinput', label: '  USB Mic — 话筒 🎙  ' },
      { deviceId: 'b', kind: 'audioinput', label: 'USB Mic' },
      { deviceId: '', kind: 'videoinput', label: '' },
      { deviceId: 'c', kind: 'videoinput', label: '' },
      { deviceId: 'd', kind: 'audiooutput', label: 'Speakers' },
      { deviceId: '__proto__', kind: 'videoinput', label: 'Odd' },
    ]);
    expect(list.microphones).toEqual([
      { id: 'a', kind: 'audioinput', label: 'Microphone 1', named: false },
      { id: 'b', kind: 'audioinput', label: 'USB Mic — 话筒 🎙', named: true },
    ]);
    expect(list.cameras.map((c) => c.label)).toEqual(['Camera 1', 'Odd']);
  });

  it('returns empty lists where the browser cannot enumerate', async () => {
    expect(await listDevices({})).toEqual({ microphones: [], cameras: [] });
    expect(await listDevices({ enumerateDevices: () => Promise.reject(new Error('no')) })).toEqual({
      microphones: [],
      cameras: [],
    });
  });

  it('reports plugged-in devices until unsubscribed', async () => {
    const target = new EventTarget();
    let infos = [{ deviceId: 'a', kind: 'audioinput', label: 'One' }];
    const devices = {
      enumerateDevices: async () => infos,
      addEventListener: (type: 'devicechange', l: () => void) => target.addEventListener(type, l),
      removeEventListener: (type: 'devicechange', l: () => void) =>
        target.removeEventListener(type, l),
    };
    const seen = vi.fn();
    const stop = watchDevices(seen, devices);
    infos = [...infos, { deviceId: 'b', kind: 'videoinput', label: 'Cam' }];
    target.dispatchEvent(new Event('devicechange'));
    await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    expect(seen.mock.calls[0]?.[0].cameras).toHaveLength(1);
    stop();
    target.dispatchEvent(new Event('devicechange'));
    await Promise.resolve();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(watchDevices(seen, {})).toBeTypeOf('function');
  });
});

describe('constraints', () => {
  it('asks for a resolution as ideal, a device as exact, a facing direction otherwise', () => {
    expect(videoConstraints({ resolution: '1080p' })).toEqual({
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    });
    expect(videoConstraints({ resolution: 'best', facing: 'environment' })).toEqual({
      width: { ideal: 4096 },
      height: { ideal: 2160 },
      facingMode: { ideal: 'environment' },
    });
    expect(videoConstraints({ deviceId: 'cam', facing: 'user' })).toEqual({
      width: { ideal: 1280 },
      height: { ideal: 720 },
      deviceId: { exact: 'cam' },
    });
  });

  it('switches voice processing on or off together', () => {
    expect(audioConstraints({})).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    });
    expect(audioConstraints({ voice: false, deviceId: 'mic' })).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      deviceId: { exact: 'mic' },
    });
  });
});

// ---------------------------------------------------------------- recorder

describe('ElapsedClock', () => {
  it('counts only recording time', () => {
    const clock = new ElapsedClock();
    expect(clock.read(500)).toBe(0);
    clock.start(1000);
    expect(clock.read(1500)).toBe(500);
    clock.pause(2000);
    clock.pause(2500);
    expect(clock.read(9000)).toBe(1000);
    clock.resume(10_000);
    clock.resume(10_500);
    expect(clock.read(10_250)).toBe(1250);
    clock.start(20_000);
    expect(clock.read(20_000)).toBe(0);
  });

  it('never goes backwards when the clock does', () => {
    const clock = new ElapsedClock();
    clock.start(1000);
    expect(clock.read(900)).toBe(0);
  });
});

describe('createRecorder', () => {
  it('records, pauses, resumes and stops with the time and a correctly named blob', async () => {
    const rig = setup({ format: { mimeType: 'audio/webm;codecs=opus', container: 'webm' } });
    const { controller } = rig;
    expect(controller.state).toBe('idle');
    expect(controller.canPause).toBe(true);
    controller.start();
    expect(rig.fake.options.mimeType).toBe('audio/webm;codecs=opus');
    expect(rig.fake.timeslice).toBe(1000);
    rig.fake.emit(WEBM_HEAD);
    rig.advance(1000);
    controller.pause();
    expect(controller.state).toBe('paused');
    rig.advance(5000);
    controller.resume();
    rig.advance(500);
    rig.fake.emit('more');
    expect(controller.elapsedMs()).toBe(1500);
    expect(controller.bytes()).toBe(WEBM_HEAD.length + 4);
    controller.stop();
    const recording = await controller.done;
    expect(recording).toMatchObject({
      reason: 'user',
      durationMs: 1500,
      extension: 'webm',
      container: 'webm',
      mimeType: 'audio/webm;codecs=opus',
      bytes: WEBM_HEAD.length + 4,
    });
    expect(recording.blob.type).toBe('audio/webm;codecs=opus');
    expect(controller.state).toBe('stopped');
    expect(rig.ticking).toBe(false);
  });

  it('names a Safari recording .m4a from its bytes', async () => {
    const rig = setup({}, 'audio/mp4');
    rig.controller.start();
    rig.fake.emit(MP4_HEAD);
    rig.controller.stop();
    const recording = await rig.controller.done;
    expect(recording.extension).toBe('m4a');
    expect(recording.mimeType).toBe('audio/mp4');
    expect(rig.fake.options.mimeType).toBeUndefined();
  });

  it('stops at the size cap and keeps everything recorded', async () => {
    const rig = setup({ maxBytes: 10 });
    rig.controller.start();
    rig.fake.emit(WEBM_HEAD);
    expect(rig.controller.state).toBe('recording');
    rig.fake.emit('12345');
    expect(rig.controller.state).toBe('stopped');
    const recording = await rig.controller.done;
    expect(recording.reason).toBe('size-limit');
    expect(recording.bytes).toBe(WEBM_HEAD.length + 5);
  });

  it('stops at the time cap, not counting pauses', async () => {
    const rig = setup({ maxMs: 3000 });
    rig.controller.start();
    rig.fake.emit(WEBM_HEAD);
    rig.advance(2000);
    rig.controller.pause();
    rig.advance(60_000);
    expect(rig.controller.state).toBe('paused');
    rig.controller.resume();
    rig.advance(999);
    expect(rig.controller.state).toBe('recording');
    rig.advance(1);
    expect(rig.controller.state).toBe('stopped');
    const recording = await rig.controller.done;
    expect(recording).toMatchObject({ reason: 'time-limit', durationMs: 3000 });
  });

  it('stops when a watched track ends by itself, and ignores the others', async () => {
    const { stream, tracks } = fakeStream('video', 'audio');
    const [video, audio] = tracks;
    const controller = createRecorder(stream, {
      kind: 'video',
      stopWhenEnded: [video as unknown as MediaStreamTrack],
      createRecorder: () => new FakeRecorder('video/webm', {}),
    });
    controller.start();
    audio?.endByItself();
    expect(controller.state).toBe('recording');
    video?.endByItself();
    const recording = await controller.done;
    expect(recording.reason).toBe('track-ended');
    expect(recording.extension).toBe('webm');
  });

  it('keeps what was recorded when the browser reports an error', async () => {
    const rig = setup();
    rig.controller.start();
    rig.fake.emit(OGG_HEAD);
    rig.fake.onerror?.({ name: 'UnknownError' });
    const recording = await rig.controller.done;
    expect(recording.reason).toBe('error');
    expect(recording.error?.message).toBe('The browser stopped the recording because of an error.');
    expect(recording.extension).toBe('ogg');
    expect(recording.bytes).toBe(OGG_HEAD.length);
  });

  it('keeps the last chunk a failing browser hands over after its error', async () => {
    const rig = setup();
    rig.controller.start();
    rig.fake.emit(WEBM_HEAD);
    // A fatal error: the recorder goes inactive, reports the error, then
    // delivers its last data and fires stop as later tasks.
    rig.fake.state = 'inactive';
    rig.fake.onerror?.({ name: 'UnknownError' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    rig.fake.emit('tail');
    rig.fake.onstop?.();
    const recording = await rig.controller.done;
    expect(recording.reason).toBe('error');
    expect(recording.bytes).toBe(WEBM_HEAD.length + 4);
  });

  it('keeps the last chunk when a track ends after the browser already stopped', async () => {
    const rig = setup();
    rig.controller.start();
    rig.fake.emit(WEBM_HEAD);
    rig.fake.state = 'inactive';
    rig.tracks[0]?.endByItself();
    await new Promise((resolve) => setTimeout(resolve, 20));
    rig.fake.emit('tail');
    rig.fake.onstop?.();
    const recording = await rig.controller.done;
    expect(recording.reason).toBe('track-ended');
    expect(recording.bytes).toBe(WEBM_HEAD.length + 4);
  });

  it('settles when the browser stops on its own', async () => {
    const rig = setup();
    rig.controller.start();
    rig.fake.emit(WEBM_HEAD);
    rig.fake.state = 'inactive';
    rig.fake.onstop?.();
    expect((await rig.controller.done).reason).toBe('track-ended');
  });

  it('settles with what arrived when the browser never sends its stop event', async () => {
    vi.useFakeTimers();
    try {
      const rig = setup();
      rig.controller.start();
      rig.fake.emit(WEBM_HEAD);
      rig.fake.stop = () => {
        rig.fake.state = 'inactive';
      };
      rig.controller.stop();
      await vi.advanceTimersByTimeAsync(STOP_GRACE_MS);
      const recording = await rig.controller.done;
      expect(recording).toMatchObject({ reason: 'user', bytes: WEBM_HEAD.length });
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves an empty recording when stopped before it started', async () => {
    const rig = setup();
    rig.controller.stop();
    const recording = await rig.controller.done;
    expect(recording.bytes).toBe(0);
    expect(recording.extension).toBe('webm');
  });

  it('ignores calls in the wrong state and empty chunks', async () => {
    const onChange = vi.fn();
    const rig = setup({ onChange });
    rig.controller.pause();
    rig.controller.resume();
    expect(rig.controller.state).toBe('idle');
    rig.controller.start();
    rig.controller.start();
    rig.controller.resume();
    rig.fake.ondataavailable?.({ data: new Blob([]) });
    expect(rig.controller.bytes()).toBe(0);
    rig.controller.stop();
    rig.controller.stop();
    rig.controller.pause();
    await rig.controller.done;
    expect(onChange).toHaveBeenCalled();
  });

  it('cannot pause where the browser cannot', () => {
    const { stream } = fakeStream('audio');
    const bare: MediaRecorderLike = {
      state: 'inactive',
      mimeType: '',
      ondataavailable: null,
      onstop: null,
      onerror: null,
      start() {},
      stop() {},
    };
    const controller = createRecorder(stream, { kind: 'audio', createRecorder: () => bare });
    expect(controller.canPause).toBe(false);
    controller.start();
    controller.pause();
    expect(controller.state).toBe('recording');
    controller.stop();
  });

  it('turns a recorder that will not start into plain words', () => {
    const { stream } = fakeStream('audio');
    expect(() =>
      createRecorder(stream, {
        kind: 'audio',
        createRecorder: () => {
          throw new Error('NotSupportedError');
        },
      }),
    ).toThrow('The browser could not start recording.');
    const controller = createRecorder(stream, {
      kind: 'audio',
      createRecorder: () => {
        const broken = new FakeRecorder('', {});
        broken.start = () => {
          throw new Error('InvalidStateError');
        };
        return broken;
      },
    });
    expect(() => controller.start()).toThrow('The browser could not start recording.');
  });

  it('holds a large recording without losing a byte', async () => {
    const rig = setup();
    rig.controller.start();
    rig.fake.emit(WEBM_HEAD);
    const chunk = new Uint8Array(1024 * 1024);
    for (let i = 0; i < 64; i += 1) rig.fake.emit(chunk);
    rig.controller.stop();
    const recording = await rig.controller.done;
    expect(recording.bytes).toBe(WEBM_HEAD.length + 64 * 1024 * 1024);
    expect(recording.blob.size).toBe(recording.bytes);
  });
});

// ---------------------------------------------------------------- levels and frames

describe('levels', () => {
  it('measures a full-scale square wave as 0 dBFS', () => {
    const square = Float32Array.from({ length: 512 }, (_, i) => (i % 2 ? 1 : -1));
    expect(rmsOf(square)).toBe(1);
    expect(toDbfs(rmsOf(square))).toBe(0);
  });

  it('measures a full-scale sine at about -3.01 dBFS RMS and 0 dBFS peak', () => {
    const sine = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((2 * Math.PI * i) / 48));
    expect(toDbfs(rmsOf(sine))).toBeCloseTo(-3.0103, 3);
    expect(toDbfs(peakOf(sine))).toBeCloseTo(0, 6);
  });

  it('puts half amplitude at about -6.02 dBFS', () => {
    expect(toDbfs(0.5)).toBeCloseTo(-6.0206, 4);
    expect(toDbfs(0.001)).toBeCloseTo(-60, 6);
  });

  it('reads silence, empty and nonsense as the floor', () => {
    expect(rmsOf([])).toBe(0);
    expect(toDbfs(0)).toBe(SILENCE_DB);
    expect(toDbfs(-1)).toBe(SILENCE_DB);
    expect(toDbfs(Number.NaN)).toBe(SILENCE_DB);
    expect(toDbfs(1e-12)).toBe(SILENCE_DB);
    expect(toDbfs(Number.POSITIVE_INFINITY)).toBe(SILENCE_DB);
  });

  it('places a level on the meter', () => {
    expect(meterFraction(-60)).toBe(0);
    expect(meterFraction(-90)).toBe(0);
    expect(meterFraction(-30)).toBe(0.5);
    expect(meterFraction(0)).toBe(1);
    expect(meterFraction(3)).toBe(1);
    expect(meterFraction(-20, -40)).toBe(0.5);
    expect(meterFraction(Number.NaN)).toBe(0);
  });

  it('gives no meter, rather than throwing, when the browser refuses the audio graph', () => {
    let closed = false;
    class RefusingContext {
      createMediaStreamSource() {
        throw new DOMException('different sample rate', 'NotSupportedError');
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        closed = true;
        return Promise.resolve();
      }
    }
    vi.stubGlobal('AudioContext', RefusingContext);
    try {
      expect(createLevelMeter(fakeStream('audio').stream)).toBeNull();
      expect(closed).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('converts byte samples', () => {
    const out = bytesToSamples([0, 128, 255, 64], new Float32Array(4));
    expect([...out]).toEqual([-1, 0, 127 / 128, -0.5]);
  });
});

describe('fitFrame', () => {
  it('keeps a camera frame at its own size', () => {
    expect(fitFrame(1920, 1080)).toEqual({ width: 1920, height: 1080, scaled: false });
    expect(fitFrame(4032, 3024)).toEqual({ width: 4032, height: 3024, scaled: false });
    expect(fitFrame(4096, 4096)).toEqual({ width: 4096, height: 4096, scaled: false });
  });

  it('scales an oversized frame evenly under the iPhone limit', () => {
    const fitted = fitFrame(8000, 6000);
    expect(fitted.scaled).toBe(true);
    expect(fitted.width * fitted.height).toBeLessThanOrEqual(16_777_216);
    expect(fitted.width / fitted.height).toBeCloseTo(8000 / 6000, 2);
    expect(fitFrame(100_000, 1)).toEqual({ width: 16_384, height: 1, scaled: true });
  });

  it('returns 0 × 0 for a video with no frame yet', () => {
    expect(fitFrame(0, 0).width).toBe(0);
    expect(fitFrame(Number.NaN, 10).width).toBe(0);
    expect(fitFrame(-5, 10).width).toBe(0);
    expect(fitFrame(Number.POSITIVE_INFINITY, 10).width).toBe(0);
  });
});

describe('SilenceWatch', () => {
  it('says nothing until the input has been digitally silent for the whole wait', () => {
    const watch = new SilenceWatch();
    expect(watch.push(SILENCE_DB, 1000)).toBe(false);
    expect(watch.push(SILENCE_DB, 1000 + NO_SOUND_MS - 1)).toBe(false);
    expect(watch.push(SILENCE_DB, 1000 + NO_SOUND_MS)).toBe(true);
    expect(watch.push(-Infinity, 9000)).toBe(true);
  });

  it('starts again as soon as any sound arrives, however quiet', () => {
    const watch = new SilenceWatch(100);
    watch.push(SILENCE_DB, 0);
    expect(watch.push(SILENCE_DB, 150)).toBe(true);
    expect(watch.push(-99.9, 160)).toBe(false);
    expect(watch.push(SILENCE_DB, 170)).toBe(false);
    expect(watch.push(SILENCE_DB, 269)).toBe(false);
    expect(watch.push(SILENCE_DB, 270)).toBe(true);
  });

  it('forgets the silence on reset', () => {
    const watch = new SilenceWatch(100);
    watch.push(SILENCE_DB, 0);
    watch.reset();
    expect(watch.push(SILENCE_DB, 150)).toBe(false);
  });

  it('has words for the notice', () => {
    expect(NO_SOUND_NOTICE.message).toMatch(/No sound/);
    expect(NO_SOUND_NOTICE.hint).toMatch(/tap/);
  });
});

describe('createAudioTap', () => {
  class FakeAnalyser {
    fftSize = 2048;
    getFloatTimeDomainData(into: Float32Array) {
      for (let i = 0; i < into.length; i += 1) into[i] = i / into.length;
    }
  }
  class ByteAnalyser {
    fftSize = 2048;
    getByteTimeDomainData(into: Uint8Array) {
      into.fill(192);
    }
  }
  function fakeContext(Analyser: new () => object, log: string[]) {
    return class {
      sampleRate = 44_100;
      createMediaStreamSource() {
        return { connect: () => log.push('connect'), disconnect: () => log.push('disconnect') };
      }
      createAnalyser() {
        return new Analyser();
      }
      resume() {
        log.push('resume');
        return Promise.resolve();
      }
      close() {
        log.push('close');
        return Promise.resolve();
      }
    };
  }

  it('reads the latest samples at the context rate, into one reused buffer', () => {
    const log: string[] = [];
    vi.stubGlobal('AudioContext', fakeContext(FakeAnalyser, log));
    try {
      const tap = createAudioTap(fakeStream('audio').stream, { size: 4096 });
      expect(tap?.sampleRate).toBe(44_100);
      expect(tap?.size).toBe(4096);
      const first = tap?.read();
      expect(first?.length).toBe(4096);
      expect(first?.[2048]).toBe(0.5);
      expect(tap?.read()).toBe(first);
      tap?.close();
      expect(log).toEqual(['connect', 'resume', 'disconnect', 'close']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to byte samples where the float call is missing', () => {
    vi.stubGlobal('AudioContext', fakeContext(ByteAnalyser, []));
    try {
      const samples = createAudioTap(fakeStream('audio').stream, { size: 32 })?.read();
      expect(samples?.[0]).toBe(0.5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('gives no tap without Web Audio, without an audio track, or when refused', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    try {
      expect(createAudioTap(fakeStream('audio').stream)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
    const log: string[] = [];
    vi.stubGlobal('AudioContext', fakeContext(FakeAnalyser, log));
    try {
      expect(createAudioTap(fakeStream('video').stream)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
    let closed = false;
    vi.stubGlobal(
      'AudioContext',
      class {
        createMediaStreamSource() {
          throw new DOMException('different sample rate', 'NotSupportedError');
        }
        close() {
          closed = true;
          return Promise.resolve();
        }
      },
    );
    try {
      expect(createAudioTap(fakeStream('audio').stream)).toBeNull();
      expect(closed).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('refuses sizes an analyser cannot take', () => {
    const { stream } = fakeStream('audio');
    for (const size of [0, 16, 1000, 65_536, 2.5, Number.NaN]) {
      expect(() => createAudioTap(stream, { size })).toThrow(RangeError);
    }
  });
});
