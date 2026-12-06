'use client';

import { Circle, Mic, MicOff, Pause, Play, Square, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserTypeSupport,
  captureFileName,
  captureProblem,
  createLevelMeter,
  createRecorder,
  detectCapture,
  listDevices,
  openStream,
  pickRecordingFormat,
  recordingToWav,
  watchDevices,
  type CaptureDevice,
  type CaptureHandle,
  type LevelMeter,
  type Recording,
  type RecorderController,
} from '@/engines/media-capture';
import { isAbortError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  LazyResultBar,
  Notice,
  preloadResultBar,
  Pane,
  ProgressBar,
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
  canConvertToWav,
  clockText,
  describeRecording,
  meterReading,
  microphoneRequest,
  stopMessage,
  wavName,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * No shell captures from a device, so this is a custom layout on the
 * media-capture engine. The microphone is opened only from a tap (iOS needs
 * that), and every track is ended when the person turns it off, switches
 * device, leaves the page or the component unmounts.
 */

type Phase = 'off' | 'starting' | 'ready' | 'recording' | 'paused';
type Take = { result: Recording; name: string };

export default function VoiceRecorder() {
  const { values, set } = useFieldValues(fields);
  const [problem] = useState(() =>
    captureProblem(detectCapture(), { userMedia: true, recording: true }),
  );
  const [phase, setPhase] = useState<Phase>('off');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [devices, setDevices] = useState<CaptureDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [canPause, setCanPause] = useState(true);
  const [take, setTake] = useState<Take | null>(null);
  const [wav, setWav] = useState<Blob | null>(null);
  const [converting, setConverting] = useState(false);

  const handleRef = useRef<CaptureHandle | null>(null);
  const meterRef = useRef<LevelMeter | null>(null);
  const recorderRef = useRef<RecorderController | null>(null);
  const openingRef = useRef<AbortController | null>(null);
  const convertingRef = useRef<AbortController | null>(null);
  const meterBoxRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const levelTextRef = useRef<HTMLSpanElement>(null);
  const url = useObjectUrl(take?.result.blob);

  const micOff = useCallback(() => {
    openingRef.current?.abort();
    openingRef.current = null;
    meterRef.current?.close();
    meterRef.current = null;
    handleRef.current?.stop();
    handleRef.current = null;
  }, []);

  useEffect(() => {
    if (problem) return;
    let active = true;
    void listDevices().then((list) => {
      if (active) setDevices(list.microphones);
    });
    const unwatch = watchDevices((list) => setDevices(list.microphones));
    return () => {
      active = false;
      unwatch();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      recorder?.stop();
      convertingRef.current?.abort();
      micOff();
    };
  }, [problem, micOff]);

  // The level meter is drawn straight to the DOM: React need not re-render 60 times a second.
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'recording' && phase !== 'paused') return;
    let frame = 0;
    let lastText = -Infinity;
    const draw = (time: number) => {
      const meter = meterRef.current;
      if (meter && barRef.current) {
        const { fraction, text } = meterReading(meter.read().rmsDb);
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
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setElapsed(recorderRef.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function turnOn(nextDeviceId: string, options: Options) {
    micOff();
    setError(null);
    setNotice(null);
    setPhase('starting');
    const opening = new AbortController();
    openingRef.current = opening;
    try {
      const handle = await openStream(microphoneRequest(options, nextDeviceId || undefined), {
        signal: opening.signal,
      });
      openingRef.current = null;
      handleRef.current = handle;
      meterRef.current = createLevelMeter(handle.stream);
      handle.stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (handleRef.current !== handle) return;
        // While recording, the recorder notices on its own and says so.
        if (!recorderRef.current) {
          micOff();
          setPhase('off');
          setNotice(s.micEnded);
        }
      });
      setPhase('ready');
      // Names are only given once permission has been granted.
      setDevices((await listDevices()).microphones);
    } catch (caught) {
      if (opening.signal.aborted || isAbortError(caught)) return;
      openingRef.current = null;
      setError(caught);
      setPhase('off');
    }
  }

  function turnOff() {
    micOff();
    setPhase('off');
  }

  function record() {
    // A take is on its way: the bar that will hold it is fetched now.
    preloadResultBar();
    const handle = handleRef.current;
    if (!handle) return;
    meterRef.current?.resume();
    setError(null);
    setNotice(null);
    // A conversion still running belongs to the take being replaced.
    convertingRef.current?.abort();
    setTake(null);
    setWav(null);
    setElapsed(0);
    try {
      const recorder = createRecorder(handle.stream, {
        kind: 'audio',
        format: pickRecordingFormat('audio', browserTypeSupport()),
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
        // A microphone that ended by itself is not stopped through the handle.
        const live =
          handleRef.current === handle &&
          !handle.stopped &&
          handle.stream.getTracks().every((track) => track.readyState === 'live');
        if (!live) micOff();
        setPhase(live ? 'ready' : 'off');
      });
    } catch (caught) {
      recorderRef.current = null;
      setError(caught);
    }
  }

  async function convert() {
    if (!take) return;
    const controller = new AbortController();
    convertingRef.current = controller;
    setConverting(true);
    setError(null);
    try {
      setWav(await recordingToWav(take.result.blob, { signal: controller.signal }));
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught);
    } finally {
      if (convertingRef.current === controller) convertingRef.current = null;
      setConverting(false);
    }
  }

  function discard() {
    convertingRef.current?.abort();
    setTake(null);
    setWav(null);
    setNotice(null);
  }

  // One list for as long as the take stands, so the bar keeps the same file.
  const outputs = useMemo(
    () => (take ? [{ name: take.name, blob: take.result.blob }] : []),
    [take],
  );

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

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        {/* Locked while recording: a change could not reach the open microphone,
            and the next take would then not match what the switch shows. */}
        <fieldset disabled={busy} className="min-w-0">
          <FieldsForm
            fields={fields}
            values={values}
            layout="row"
            onChange={(key, value) => {
              set(key, value);
              if (phase === 'ready') void turnOn(deviceId, { ...values, [key]: value });
            }}
          />
        </fieldset>
        {devices.length > 1 ? (
          <Select
            label={s.microphone}
            value={deviceId}
            disabled={busy || phase === 'starting'}
            options={[
              { value: '', label: s.defaultMicrophone },
              ...devices.map((device) => ({ value: device.id, label: device.label })),
            ]}
            onChange={(next) => {
              setDeviceId(next);
              if (phase === 'ready') void turnOn(next, values);
            }}
          />
        ) : null}
      </Card>

      <Pane
        title={s.microphonePane}
        actions={
          phase === 'ready' ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<MicOff aria-hidden="true" />}
              onClick={turnOff}
            >
              {s.turnOff}
            </Button>
          ) : null
        }
      >
        {live ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink-soft">{s.inputLevel}</span>
                <span ref={levelTextRef} aria-hidden="true" className="text-ink-faint tabular">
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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm">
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
                ) : null}
              </p>
              <div className="flex flex-wrap gap-2">
                {phase === 'ready' ? (
                  <Button variant="primary" icon={<Circle aria-hidden="true" />} onClick={record}>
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
        ) : (
          <EmptyState
            icon={<Mic aria-hidden="true" />}
            title={s.offTitle}
            actions={
              <Button
                variant="primary"
                icon={<Mic aria-hidden="true" />}
                disabled={phase === 'starting'}
                onClick={() => void turnOn(deviceId, values)}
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
            <audio controls src={url} aria-label={s.playerLabel} className="w-full" />
            <Readout data={describeRecording(take.result)} />
            <LazyResultBar
              status="done"
              label={s.resultBar}
              headline={s.recordingReady}
              outputs={outputs}
              // Once the WAV has been made, it is the other way to save the take.
              alternatives={
                wav
                  ? [{ label: s.saveWav, filename: wavName(take.name), content: () => wav }]
                  : undefined
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              {!canConvertToWav(take.result.durationMs) || wav ? null : (
                <Button disabled={converting} onClick={() => void convert()}>
                  {converting ? s.converting : s.convertWav}
                </Button>
              )}
              {wav ? (
                <p role="status" className="text-sm text-ink-soft">
                  {s.wavReady}
                </p>
              ) : null}
              <Button variant="ghost" icon={<Trash2 aria-hidden="true" />} onClick={discard}>
                {s.discard}
              </Button>
            </div>
            {converting ? <ProgressBar label={s.converting} /> : null}
            {canConvertToWav(take.result.durationMs) ? null : (
              <p className="text-sm text-ink-soft">{s.wavTooLong}</p>
            )}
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
