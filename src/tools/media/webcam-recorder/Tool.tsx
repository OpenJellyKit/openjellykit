'use client';

import { Circle, Pause, Play, Square, Trash2, Video, VideoOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserTypeSupport,
  captureFileName,
  captureProblem,
  createRecorder,
  detectCapture,
  listDevices,
  openStream,
  pickRecordingFormat,
  watchDevices,
  type CaptureHandle,
  type DeviceList,
  type Recording,
  type RecorderController,
} from '@/engines/media-capture';
import { isAbortError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  Button,
  Card,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Readout,
  Select,
  ToolLayout,
  useFieldValues,
  useObjectUrl,
} from '@/ui';
import {
  FILE_STEM,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_MS,
  cameraRequest,
  clockText,
  describeRecording,
  stopMessage,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * A custom layout on the media-capture engine. The camera (and microphone)
 * open only from a tap; their tracks end when turned off, when a device or
 * option changes, when the page is left and on unmount. The preview is muted
 * so the microphone does not hear itself.
 */

type Phase = 'off' | 'starting' | 'ready' | 'recording' | 'paused';
type Take = { result: Recording; name: string };
type Choice = { camera: string; microphone: string };

const NO_DEVICES: DeviceList = { microphones: [], cameras: [] };

export default function WebcamRecorder() {
  const { values, set } = useFieldValues(fields);
  const [problem] = useState(() =>
    captureProblem(detectCapture(), { userMedia: true, recording: true }),
  );
  const [phase, setPhase] = useState<Phase>('off');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [devices, setDevices] = useState<DeviceList>(NO_DEVICES);
  const [choice, setChoice] = useState<Choice>({ camera: '', microphone: '' });
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [hasSound, setHasSound] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [canPause, setCanPause] = useState(true);
  const [take, setTake] = useState<Take | null>(null);

  const handleRef = useRef<CaptureHandle | null>(null);
  const recorderRef = useRef<RecorderController | null>(null);
  const openingRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const url = useObjectUrl(take?.result.blob);

  const cameraOff = useCallback(() => {
    openingRef.current?.abort();
    openingRef.current = null;
    handleRef.current?.stop();
    handleRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setFrame(null);
  }, []);

  useEffect(() => {
    if (problem) return;
    let active = true;
    void listDevices().then((list) => {
      if (active) setDevices(list);
    });
    const unwatch = watchDevices(setDevices);
    return () => {
      active = false;
      unwatch();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      recorder?.stop();
      cameraOff();
    };
  }, [problem, cameraOff]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setElapsed(recorderRef.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function turnOn(options: Options, devicesChosen: Choice) {
    cameraOff();
    setError(null);
    setNotice(null);
    setPhase('starting');
    const opening = new AbortController();
    openingRef.current = opening;
    try {
      const handle = await openStream(
        cameraRequest(
          options,
          devicesChosen.camera || undefined,
          devicesChosen.microphone || undefined,
        ),
        { signal: opening.signal },
      );
      openingRef.current = null;
      handleRef.current = handle;
      setHasSound(handle.stream.getAudioTracks().length > 0);
      handle.stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (handleRef.current !== handle || recorderRef.current) return;
        cameraOff();
        setPhase('off');
        setNotice(s.cameraEnded);
      });
      const video = videoRef.current;
      if (video) {
        video.srcObject = handle.stream;
        void video.play().catch(() => {});
      }
      setPhase('ready');
      setDevices(await listDevices());
    } catch (caught) {
      if (opening.signal.aborted || isAbortError(caught)) return;
      openingRef.current = null;
      setError(caught);
      setPhase('off');
    }
  }

  function turnOff() {
    cameraOff();
    setPhase('off');
  }

  function readFrameSize() {
    const video = videoRef.current;
    if (video && video.videoWidth > 0) {
      setFrame({ width: video.videoWidth, height: video.videoHeight });
    }
  }

  function record() {
    const handle = handleRef.current;
    if (!handle) return;
    setError(null);
    setNotice(null);
    setTake(null);
    setElapsed(0);
    try {
      const recorder = createRecorder(handle.stream, {
        kind: 'video',
        format: pickRecordingFormat('video', browserTypeSupport(), {
          audio: handle.stream.getAudioTracks().length > 0,
        }),
        maxMs: MAX_RECORDING_MS,
        maxBytes: MAX_RECORDING_BYTES,
        onChange: () => {
          if (recorderRef.current !== recorder) return;
          if (recorder.state === 'recording' || recorder.state === 'paused') {
            setPhase(recorder.state);
          }
          setElapsed(recorder.elapsedMs());
        },
      });
      recorderRef.current = recorder;
      setCanPause(recorder.canPause);
      recorder.start();
      void recorder.done.then((result) => {
        if (recorderRef.current !== recorder) return;
        recorderRef.current = null;
        setTake({ result, name: captureFileName(FILE_STEM, result.extension, new Date()) });
        setNotice(stopMessage(result.reason));
        if (result.error) setError(result.error);
        const tracksLive = handle.stream.getTracks().every((track) => track.readyState === 'live');
        if (handleRef.current === handle && !handle.stopped && tracksLive) {
          setPhase('ready');
        } else {
          cameraOff();
          setPhase('off');
        }
      });
    } catch (caught) {
      recorderRef.current = null;
      setError(caught);
    }
  }

  function reopenIfReady(options: Options, devicesChosen: Choice) {
    if (phase === 'ready') void turnOn(options, devicesChosen);
  }

  if (problem) {
    return (
      <ToolLayout>
        <ErrorNotice error={problem} />
        <Notice>{s.privacy}</Notice>
      </ToolLayout>
    );
  }

  const live = phase === 'ready' || phase === 'recording' || phase === 'paused';
  const busy = phase === 'recording' || phase === 'paused';
  const locked = busy || phase === 'starting';

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        {/* Locked while recording: a change could not reach the open camera,
            and the next take would then not match what the options show. */}
        <fieldset disabled={busy} className="min-w-0">
          <FieldsForm
            fields={fields}
            values={values}
            layout="row"
            onChange={(key, value) => {
              set(key, value);
              if (key !== 'mirror') reopenIfReady({ ...values, [key]: value }, choice);
            }}
          />
        </fieldset>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {devices.cameras.length > 1 ? (
            <Select
              label={s.camera}
              value={choice.camera}
              disabled={locked}
              options={[
                { value: '', label: s.defaultCamera },
                ...devices.cameras.map((device) => ({ value: device.id, label: device.label })),
              ]}
              onChange={(camera) => {
                const next = { ...choice, camera };
                setChoice(next);
                reopenIfReady(values, next);
              }}
            />
          ) : null}
          {values.sound && devices.microphones.length > 1 ? (
            <Select
              label={s.microphone}
              value={choice.microphone}
              disabled={locked}
              options={[
                { value: '', label: s.defaultMicrophone },
                ...devices.microphones.map((device) => ({ value: device.id, label: device.label })),
              ]}
              onChange={(microphone) => {
                const next = { ...choice, microphone };
                setChoice(next);
                reopenIfReady(values, next);
              }}
            />
          ) : null}
        </div>
      </Card>

      <Pane
        title={s.cameraPane}
        actions={
          phase === 'ready' ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<VideoOff aria-hidden="true" />}
              onClick={turnOff}
            >
              {s.turnOff}
            </Button>
          ) : null
        }
      >
        <div className={live ? 'flex flex-col gap-4' : 'hidden'}>
          <div className="flex justify-center overflow-hidden rounded-md bg-sunken">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              aria-label={s.previewLabel}
              onLoadedMetadata={readFrameSize}
              onResize={readFrameSize}
              className="block max-h-[60vh] w-full object-contain"
              style={{ transform: values.mirror ? code`scaleX(-1)` : undefined }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span
                aria-hidden="true"
                className={
                  phase === 'recording'
                    ? 'size-2.5 rounded-full bg-danger'
                    : 'size-2.5 rounded-full bg-line-strong'
                }
              />
              <span role="status" className="font-medium">
                {phase === 'recording'
                  ? s.recordingNow
                  : phase === 'paused'
                    ? s.pausedNow
                    : s.readyNow}
              </span>
              {busy ? (
                <span role="timer" className="text-ink-soft tabular">
                  {s.elapsedOf(clockText(elapsed), clockText(MAX_RECORDING_MS))}
                </span>
              ) : frame ? (
                <span className="text-ink-soft tabular">
                  {s.frameAndSound(
                    s.frameSize(frame.width, frame.height),
                    hasSound ? s.withSound : s.withoutSound,
                  )}
                </span>
              ) : null}
            </p>
            <div className="flex flex-wrap gap-2">
              {phase === 'ready' ? (
                <Button
                  variant="primary"
                  icon={<Circle aria-hidden="true" />}
                  disabled={!frame}
                  onClick={record}
                >
                  {s.record}
                </Button>
              ) : null}
              {phase === 'recording' && canPause ? (
                <Button
                  icon={<Pause aria-hidden="true" />}
                  onClick={() => recorderRef.current?.pause()}
                >
                  {s.pause}
                </Button>
              ) : null}
              {phase === 'paused' ? (
                <Button
                  icon={<Play aria-hidden="true" />}
                  onClick={() => recorderRef.current?.resume()}
                >
                  {s.resume}
                </Button>
              ) : null}
              {busy ? (
                <Button
                  variant="primary"
                  icon={<Square aria-hidden="true" />}
                  onClick={() => recorderRef.current?.stop()}
                >
                  {s.stop}
                </Button>
              ) : null}
            </div>
          </div>
          {busy && !canPause ? <p className="text-xs text-ink-faint">{s.cannotPause}</p> : null}
        </div>
        {live ? null : (
          <EmptyState
            icon={<Video aria-hidden="true" />}
            title={s.offTitle}
            actions={
              <Button
                variant="primary"
                icon={<Video aria-hidden="true" />}
                disabled={phase === 'starting'}
                onClick={() => void turnOn(values, choice)}
              >
                {phase === 'starting' ? s.starting : s.turnOn}
              </Button>
            }
          >
            {s.offText}
          </EmptyState>
        )}
      </Pane>

      {error ? <ErrorNotice error={error} /> : null}
      {notice ? (
        <Notice tone="warn" role="status">
          {notice}
        </Notice>
      ) : null}

      <Pane title={s.resultPane}>
        {take ? (
          <div className="flex flex-col gap-4">
            <div className="flex justify-center overflow-hidden rounded-md bg-sunken">
              <video
                controls
                playsInline
                src={url}
                aria-label={s.playerLabel}
                className="block max-h-[60vh] w-full object-contain"
              />
            </div>
            <Readout data={describeRecording(take.result)} />
            <div className="flex flex-wrap items-center gap-2">
              <DownloadButton
                filename={take.name}
                content={take.result.blob}
                label={s.download(take.result.extension)}
                variant="primary"
                size="md"
              />
              <Button
                variant="ghost"
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => {
                  setTake(null);
                  setNotice(null);
                }}
              >
                {s.discard}
              </Button>
            </div>
            <p className="text-xs text-ink-faint">{s.formatHelp}</p>
          </div>
        ) : (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        )}
      </Pane>

      <Notice>{s.privacy}</Notice>
    </ToolLayout>
  );
}
