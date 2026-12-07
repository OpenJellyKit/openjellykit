'use client';

import { Camera, CameraOff, Mic, MicOff, RefreshCw, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  captureProblem,
  createLevelMeter,
  detectCapture,
  NO_SOUND_NOTICE,
  openStream,
  SilenceWatch,
  sortDevices,
  type CaptureDevice,
  type CaptureHandle,
  type LevelMeter,
} from '@/engines/media-capture';
import { isAbortError, ToolError } from '@/lib/errors';
import type { Readout as ReadoutData } from '@/lib/readout';
import { code } from '@/lib/strings';
import {
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Readout,
  Select,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  TEST_SOUND,
  cameraRequest,
  describeCamera,
  describeMicrophone,
  meterReading,
  microphoneRequest,
  sortSpeakers,
  type Speaker,
  type TrackCapabilities,
  type TrackSettings,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * A custom layout on the media-capture engine: the microphone and the camera
 * are opened separately, each from a tap (iOS needs that), and each ends on
 * its own Turn off, on a device change, on leaving the page and on unmount.
 * The camera also ends when the page is hidden, so it never runs unseen.
 */

type Phase = 'off' | 'starting' | 'live';
type Devices = { microphones: CaptureDevice[]; cameras: CaptureDevice[]; speakers: Speaker[] };

const NO_DEVICES: Devices = { microphones: [], cameras: [], speakers: [] };

type DeviceSource = {
  enumerateDevices?: () => Promise<{ deviceId: string; kind: string; label: string }[]>;
};

async function readDevices(): Promise<Devices> {
  const media = (navigator as { mediaDevices?: DeviceSource }).mediaDevices;
  if (typeof media?.enumerateDevices !== 'function') return NO_DEVICES;
  try {
    const infos = await media.enumerateDevices();
    return { ...sortDevices(infos), speakers: sortSpeakers(infos) };
  } catch {
    return NO_DEVICES;
  }
}

type AudioContextClass = new () => AudioContext;

// A microphone test page says nothing about a camera, and a camera test page nothing about a microphone.
const privacyText = {
  both: s.privacy,
  microphone: s.privacyMicrophone,
  camera: s.privacyCamera,
} as const;
const namesHiddenText = {
  both: s.namesHidden,
  microphone: s.namesHiddenMicrophone,
  camera: s.namesHiddenCamera,
} as const;

type ActiveChime = { context: AudioContext; timer: ReturnType<typeof setTimeout> };

/** A short two-note chime through the default output. Returns the active handle or an error. */
function startTestSound(
  onEnd: (context: AudioContext) => void,
): { chime: ActiveChime } | { error: ToolError } {
  const scope = window as unknown as {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Context) return { error: new ToolError(s.noSound) };
  let context: AudioContext;
  try {
    context = new Context();
  } catch {
    return { error: new ToolError(s.noSound) };
  }
  const now = context.currentTime + 0.05;
  for (const note of TEST_SOUND) {
    const tone = context.createOscillator();
    tone.frequency.value = note.frequency;
    const gain = context.createGain();
    const start = now + note.start;
    const stop = now + note.stop;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.2, start + 0.03);
    gain.gain.setValueAtTime(0.2, stop - 0.1);
    gain.gain.linearRampToValueAtTime(0, stop);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(stop);
  }
  void context.resume().catch(() => {});
  const timer = setTimeout(() => {
    onEnd(context);
    void context.close().catch(() => {});
  }, 1600);
  return { chime: { context, timer } };
}

function DeviceList({
  title,
  devices,
  empty,
}: {
  title: string;
  devices: readonly { id: string; label: string }[];
  empty: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h4 className="label-caps text-ink-soft">{title}</h4>
      {devices.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-sm">
          {devices.map((device) => (
            <li key={device.id} className="break-words">
              {device.label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-faint">{empty}</p>
      )}
    </div>
  );
}

export default function MicCameraTest() {
  const { values, set } = useFieldValues(fields);
  const [problem] = useState(() => captureProblem(detectCapture(), { userMedia: true }));
  const [devices, setDevices] = useState<Devices>(NO_DEVICES);

  const [micPhase, setMicPhase] = useState<Phase>('off');
  const [micError, setMicError] = useState<unknown>(null);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [micId, setMicId] = useState('');
  const [micReport, setMicReport] = useState<ReadoutData | null>(null);
  const [hasMeter, setHasMeter] = useState(true);
  const [noSound, setNoSound] = useState(false);

  const [camPhase, setCamPhase] = useState<Phase>('off');
  const [camError, setCamError] = useState<unknown>(null);
  const [camNotice, setCamNotice] = useState<string | null>(null);
  const [camId, setCamId] = useState('');
  const [camReport, setCamReport] = useState<ReadoutData | null>(null);

  const [soundError, setSoundError] = useState<unknown>(null);

  const micRef = useRef<CaptureHandle | null>(null);
  const meterRef = useRef<LevelMeter | null>(null);
  const micOpening = useRef<AbortController | null>(null);
  const camRef = useRef<CaptureHandle | null>(null);
  const camOpening = useRef<AbortController | null>(null);
  const chimeRef = useRef<ActiveChime | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const meterBoxRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const levelTextRef = useRef<HTMLSpanElement>(null);

  const refreshDevices = useCallback(async () => setDevices(await readDevices()), []);

  const stopChime = useCallback(() => {
    const active = chimeRef.current;
    chimeRef.current = null;
    if (!active) return;
    clearTimeout(active.timer);
    void active.context.close().catch(() => {});
  }, []);

  const playTestSound = useCallback(() => {
    stopChime();
    const started = startTestSound((context) => {
      if (chimeRef.current?.context === context) chimeRef.current = null;
    });
    if ('error' in started) {
      setSoundError(started.error);
      return;
    }
    chimeRef.current = started.chime;
    setSoundError(null);
  }, [stopChime]);

  const micOff = useCallback(() => {
    micOpening.current?.abort();
    micOpening.current = null;
    meterRef.current?.close();
    meterRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
  }, []);

  const camOff = useCallback(() => {
    camOpening.current?.abort();
    camOpening.current = null;
    camRef.current?.stop();
    camRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => stopChime, [stopChime]);

  useEffect(() => {
    if (problem) return;
    let active = true;
    const take = () =>
      void readDevices().then((list) => {
        if (active) setDevices(list);
      });
    // Listed on arrival, unnamed until permission: whether the browser sees a
    // device at all is the first thing to check.
    take();
    const media = navigator.mediaDevices as MediaDevices | undefined;
    media?.addEventListener?.('devicechange', take);
    return () => {
      active = false;
      media?.removeEventListener?.('devicechange', take);
      micOff();
      camOff();
    };
  }, [problem, micOff, camOff]);

  // A camera must not run unseen: hiding the page turns it off.
  useEffect(() => {
    if (camPhase !== 'live') return;
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') return;
      camOff();
      setCamPhase('off');
      setCamReport(null);
      setCamNotice(s.cameraHidden);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [camPhase, camOff]);

  // The level meter is drawn straight to the DOM: React need not re-render 60 times a second.
  useEffect(() => {
    if (micPhase !== 'live') return;
    let frame = 0;
    let lastText = -Infinity;
    let silent = false;
    const watch = new SilenceWatch();
    const draw = (time: number) => {
      const meter = meterRef.current;
      if (meter && barRef.current) {
        const level = meter.read();
        if (watch.push(level.rmsDb, time) !== silent) {
          silent = !silent;
          setNoSound(silent);
        }
        const { fraction, text } = meterReading(level.rmsDb);
        barRef.current.style.transform = code`scaleX(${fraction})`;
        if (time - lastText > 250 && meterBoxRef.current && levelTextRef.current) {
          lastText = time;
          meterBoxRef.current.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
          meterBoxRef.current.setAttribute('aria-valuetext', text);
          levelTextRef.current.textContent = text;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const wake = () => meterRef.current?.resume();
    window.addEventListener('pointerdown', wake);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', wake);
      setNoSound(false);
    };
  }, [micPhase]);

  async function micOn(deviceId: string, options: Pick<Options, 'processing'>) {
    micOff();
    setMicError(null);
    setMicNotice(null);
    setMicPhase('starting');
    const opening = new AbortController();
    micOpening.current = opening;
    try {
      const handle = await openStream(microphoneRequest(options, deviceId || undefined), {
        signal: opening.signal,
      });
      micOpening.current = null;
      micRef.current = handle;
      meterRef.current = createLevelMeter(handle.stream);
      setHasMeter(meterRef.current !== null);
      const track = handle.stream.getAudioTracks()[0];
      setMicReport(
        describeMicrophone(track?.label ?? '', (track?.getSettings() ?? {}) as TrackSettings),
      );
      track?.addEventListener('ended', () => {
        if (micRef.current !== handle) return;
        micOff();
        setMicPhase('off');
        setMicReport(null);
        setMicNotice(s.micEnded);
      });
      setMicPhase('live');
      // Names are only given once permission has been granted.
      await refreshDevices();
    } catch (caught) {
      if (opening.signal.aborted || isAbortError(caught)) return;
      micOpening.current = null;
      setMicError(caught);
      setMicPhase('off');
    }
  }

  function describeLiveCamera(handle: CaptureHandle) {
    const track = handle.stream.getVideoTracks()[0];
    const video = videoRef.current;
    const frame =
      video && video.videoWidth > 0 ? { width: video.videoWidth, height: video.videoHeight } : null;
    const capabilities =
      track && typeof track.getCapabilities === 'function'
        ? (track.getCapabilities() as TrackCapabilities)
        : null;
    setCamReport(
      describeCamera(
        track?.label ?? '',
        (track?.getSettings() ?? {}) as TrackSettings,
        frame,
        capabilities,
      ),
    );
  }

  function refreshCameraReport() {
    if (camRef.current) describeLiveCamera(camRef.current);
  }

  async function camOn(deviceId: string, options: Pick<Options, 'resolution'>) {
    camOff();
    setCamError(null);
    setCamNotice(null);
    setCamPhase('starting');
    const opening = new AbortController();
    camOpening.current = opening;
    try {
      const handle = await openStream(cameraRequest(options, deviceId || undefined), {
        signal: opening.signal,
      });
      camOpening.current = null;
      camRef.current = handle;
      handle.stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (camRef.current !== handle) return;
        camOff();
        setCamPhase('off');
        setCamReport(null);
        setCamNotice(s.cameraEnded);
      });
      const video = videoRef.current;
      if (video) {
        video.srcObject = handle.stream;
        void video.play().catch(() => {});
      }
      describeLiveCamera(handle);
      setCamPhase('live');
      await refreshDevices();
    } catch (caught) {
      if (opening.signal.aborted || isAbortError(caught)) return;
      camOpening.current = null;
      setCamError(caught);
      setCamPhase('off');
    }
  }

  if (problem) {
    return (
      <ToolLayout>
        <ErrorNotice error={problem} />
        <Notice>{privacyText[values.test]}</Notice>
      </ToolLayout>
    );
  }

  const micLive = micPhase === 'live';
  const camLive = camPhase === 'live';
  const showMic = values.test !== 'camera';
  const showCam = values.test !== 'microphone';
  const namesHidden = [
    ...(values.test === 'camera' ? [] : devices.microphones),
    ...(values.test === 'microphone' ? [] : devices.cameras),
    ...devices.speakers,
  ].some((device) => !device.named);

  return (
    <ToolLayout>
      <Card className="py-3">
        <FieldsForm
          fields={fields}
          values={values}
          layout="row"
          onChange={(key, value) => {
            set(key, value);
            const next = { ...values, [key]: value };
            if (key === 'processing' && micLive) void micOn(micId, next);
            if (key === 'resolution' && camLive) void camOn(camId, next);
            // A device whose test is put away is released, not left running unseen.
            if (key === 'test' && value === 'camera') {
              micOff();
              setMicPhase('off');
              setMicReport(null);
            }
            if (key === 'test' && value === 'microphone') {
              camOff();
              setCamPhase('off');
              setCamReport(null);
            }
          }}
        />
      </Card>

      <Pane
        title={s.devicesPane}
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw aria-hidden="true" />}
            onClick={() => void refreshDevices()}
          >
            {s.refresh}
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {showMic ? (
            <DeviceList title={s.microphones} devices={devices.microphones} empty={s.noneFound} />
          ) : null}
          {showCam ? (
            <DeviceList title={s.cameras} devices={devices.cameras} empty={s.noneFound} />
          ) : null}
          <DeviceList title={s.speakers} devices={devices.speakers} empty={s.speakersNotListed} />
        </div>
        {namesHidden ? (
          <p className="mt-3 text-sm text-ink-soft">{namesHiddenText[values.test]}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button icon={<Volume2 aria-hidden="true" />} onClick={playTestSound}>
            {s.testSound}
          </Button>
          <span className="text-sm text-ink-soft">{s.testSoundHint}</span>
        </div>
        {soundError ? (
          <div className="mt-3">
            <ErrorNotice error={soundError} />
          </div>
        ) : null}
      </Pane>

      {showMic ? (
        <Pane
          title={s.microphonePane}
          actions={
            micLive ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<MicOff aria-hidden="true" />}
                onClick={() => {
                  micOff();
                  setMicPhase('off');
                  setMicReport(null);
                }}
              >
                {s.micOff}
              </Button>
            ) : null
          }
        >
          <div className="flex flex-col gap-4">
            {devices.microphones.length > 0 ? (
              <Select
                label={s.microphone}
                value={micId}
                disabled={micPhase === 'starting'}
                options={[
                  { value: '', label: s.defaultMicrophone },
                  ...devices.microphones.map((device) => ({
                    value: device.id,
                    label: device.label,
                  })),
                ]}
                onChange={(next) => {
                  setMicId(next);
                  if (micLive) void micOn(next, values);
                }}
              />
            ) : null}
            {micLive ? (
              <>
                {hasMeter ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-ink-soft">{s.inputLevel}</span>
                      <span
                        ref={levelTextRef}
                        aria-hidden="true"
                        className="text-ink-faint tabular"
                      >
                        {s.silent}
                      </span>
                    </div>
                    <div
                      ref={meterBoxRef}
                      role="meter"
                      aria-label={s.inputLevel}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={0}
                      aria-valuetext={s.silent}
                      className="relative h-3 overflow-hidden rounded-full bg-sunken"
                    >
                      <div
                        ref={barRef}
                        className="absolute inset-0 origin-left bg-accent"
                        style={{ transform: code`scaleX(0)` }}
                      />
                    </div>
                    <p className="text-xs text-ink-faint">{s.levelHint}</p>
                    {noSound ? (
                      <Notice tone="warn" role="status" title={NO_SOUND_NOTICE.message}>
                        {NO_SOUND_NOTICE.hint}
                      </Notice>
                    ) : null}
                  </div>
                ) : (
                  <Notice tone="warn">{s.noLevel}</Notice>
                )}
                {micReport ? <Readout data={micReport} /> : null}
              </>
            ) : (
              <EmptyState
                icon={<Mic aria-hidden="true" />}
                title={s.micOffTitle}
                actions={
                  <Button
                    variant="primary"
                    icon={<Mic aria-hidden="true" />}
                    disabled={micPhase === 'starting'}
                    onClick={() => void micOn(micId, values)}
                  >
                    {micPhase === 'starting' ? s.micStarting : s.micOn}
                  </Button>
                }
              >
                {s.micOffText}
              </EmptyState>
            )}
            {micError ? <ErrorNotice error={micError} /> : null}
            {micNotice ? (
              <Notice tone="warn" role="status">
                {micNotice}
              </Notice>
            ) : null}
          </div>
        </Pane>
      ) : null}

      {showCam ? (
        <Pane
          title={s.cameraPane}
          actions={
            camLive ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<CameraOff aria-hidden="true" />}
                onClick={() => {
                  camOff();
                  setCamPhase('off');
                  setCamReport(null);
                }}
              >
                {s.camOff}
              </Button>
            ) : null
          }
        >
          <div className="flex flex-col gap-4">
            {devices.cameras.length > 0 ? (
              <Select
                label={s.camera}
                value={camId}
                disabled={camPhase === 'starting'}
                options={[
                  { value: '', label: s.defaultCamera },
                  ...devices.cameras.map((device) => ({ value: device.id, label: device.label })),
                ]}
                onChange={(next) => {
                  setCamId(next);
                  if (camLive) void camOn(next, values);
                }}
              />
            ) : null}
            <div
              className={
                camLive ? 'flex justify-center overflow-hidden rounded-md bg-sunken' : 'hidden'
              }
            >
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                aria-label={s.previewLabel}
                onLoadedMetadata={refreshCameraReport}
                onResize={refreshCameraReport}
                className="block max-h-[60vh] w-full object-contain"
                style={{ transform: values.mirror ? code`scaleX(-1)` : undefined }}
              />
            </div>
            {camLive ? (
              camReport ? (
                <Readout data={camReport} />
              ) : null
            ) : (
              <EmptyState
                icon={<Camera aria-hidden="true" />}
                title={s.camOffTitle}
                actions={
                  <Button
                    variant="primary"
                    icon={<Camera aria-hidden="true" />}
                    disabled={camPhase === 'starting'}
                    onClick={() => void camOn(camId, values)}
                  >
                    {camPhase === 'starting' ? s.camStarting : s.camOn}
                  </Button>
                }
              >
                {s.camOffText}
              </EmptyState>
            )}
            {camError ? <ErrorNotice error={camError} /> : null}
            {camNotice ? (
              <Notice tone="warn" role="status">
                {camNotice}
              </Notice>
            ) : null}
          </div>
        </Pane>
      ) : null}

      <Notice>{privacyText[values.test]}</Notice>
    </ToolLayout>
  );
}
