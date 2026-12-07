'use client';

import { Circle, MonitorUp, Pause, Play, Square, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserTypeSupport,
  captureFileName,
  captureProblem,
  combineStreams,
  createRecorder,
  detectCapture,
  openStream,
  pickRecordingFormat,
  type CaptureHandle,
  type MixedStream,
  type Recording,
  type RecorderController,
} from '@/engines/media-capture';
import { describeError, isAbortError } from '@/lib/errors';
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
  Readout,
  ToolLayout,
  useFieldValues,
  useObjectUrl,
} from '@/ui';
import {
  FILE_STEM,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_MS,
  clockText,
  describeRecording,
  displayRequest,
  microphoneRequest,
  shouldRetryWithoutAudio,
  soundText,
  stopMessage,
  surfaceText,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout on the media-capture engine. Choosing what to share must
 * come straight from a tap, so the screen is asked for first and the
 * microphone after. The screen, the microphone and the mixer are all
 * released when the recording ends for any reason (including the browser's
 * own Stop sharing button), when the page is left and on unmount.
 */

type Phase = 'idle' | 'starting' | 'recording' | 'paused';
type Take = { result: Recording; name: string };

export default function ScreenRecorder() {
  const { values, set } = useFieldValues(fields);
  const [problem] = useState(() =>
    captureProblem(detectCapture(), { screen: true, recording: true }),
  );
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<unknown>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [surface, setSurface] = useState('');
  const [sound, setSound] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [canPause, setCanPause] = useState(true);
  const [take, setTake] = useState<Take | null>(null);

  const displayRef = useRef<CaptureHandle | null>(null);
  const micRef = useRef<CaptureHandle | null>(null);
  const mixRef = useRef<MixedStream | null>(null);
  const recorderRef = useRef<RecorderController | null>(null);
  const openingRef = useRef<AbortController | null>(null);
  const url = useObjectUrl(take?.result.blob);

  const release = useCallback(() => {
    openingRef.current?.abort();
    openingRef.current = null;
    mixRef.current?.close();
    mixRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    displayRef.current?.stop();
    displayRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;
      recorderRef.current = null;
      recorder?.stop();
      release();
    };
  }, [release]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setElapsed(recorderRef.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function start() {
    // A recording is on its way: the bar that will hold it is fetched now.
    preloadResultBar();
    release();
    setError(null);
    setWarnings([]);
    setTake(null);
    setElapsed(0);
    setPhase('starting');
    const opening = new AbortController();
    openingRef.current = opening;
    const { signal } = opening;
    try {
      let display: CaptureHandle;
      try {
        display = await openStream(displayRequest(values), { signal });
      } catch (caught) {
        if (signal.aborted || !shouldRetryWithoutAudio(caught, values.systemAudio)) throw caught;
        display = await openStream(displayRequest(values, false), { signal });
      }
      displayRef.current = display;
      const found: string[] = [];

      let microphone: CaptureHandle | null = null;
      if (values.microphone) {
        try {
          microphone = await openStream(microphoneRequest(), { signal });
          micRef.current = microphone;
        } catch (caught) {
          if (signal.aborted || isAbortError(caught)) throw caught;
          found.push(s.microphoneFailed(describeError(caught).message));
        }
      }

      const videoTracks = display.stream.getVideoTracks();
      const screenSound = display.stream.getAudioTracks().length > 0;
      if (values.systemAudio && !screenSound) found.push(s.noScreenSound);
      const mix = combineStreams(videoTracks, [
        display.stream,
        ...(microphone ? [microphone.stream] : []),
      ]);
      mixRef.current = mix;

      const recorder = createRecorder(mix.stream, {
        kind: 'video',
        format: pickRecordingFormat('video', browserTypeSupport(), {
          audio: mix.stream.getAudioTracks().length > 0,
        }),
        maxMs: MAX_RECORDING_MS,
        maxBytes: MAX_RECORDING_BYTES,
        // Only the picture ending (Stop sharing) ends the recording; a lost
        // microphone leaves the screen recording running.
        stopWhenEnded: videoTracks,
        onChange: () => {
          if (recorderRef.current !== recorder) return;
          if (recorder.state === 'recording' || recorder.state === 'paused') {
            setPhase(recorder.state);
          }
          setElapsed(recorder.elapsedMs());
        },
      });
      recorderRef.current = recorder;
      recorder.start();
      openingRef.current = null;
      setSurface(surfaceText(videoTracks[0]?.getSettings().displaySurface));
      setSound(soundText(screenSound, microphone !== null));
      setWarnings(found);
      setCanPause(recorder.canPause);
      void recorder.done.then((result) => {
        if (recorderRef.current !== recorder) return;
        recorderRef.current = null;
        release();
        setTake({ result, name: captureFileName(FILE_STEM, result.extension, new Date()) });
        const message = stopMessage(result.reason);
        setWarnings(message ? [message] : []);
        if (result.error) setError(result.error);
        setPhase('idle');
      });
    } catch (caught) {
      // Read before releasing: release aborts the request it finds open.
      const cancelled = signal.aborted || isAbortError(caught);
      if (openingRef.current === opening) {
        recorderRef.current = null;
        openingRef.current = null;
        release();
      }
      if (cancelled) return;
      setError(caught);
      setPhase('idle');
    }
  }

  if (problem) {
    return (
      <ToolLayout>
        <ErrorNotice error={problem} />
        <Notice>{s.privacy}</Notice>
      </ToolLayout>
    );
  }

  const busy = phase === 'recording' || phase === 'paused';

  return (
    <ToolLayout>
      <Card className="py-3">
        <FieldsForm fields={fields} values={values} layout="row" onChange={set} />
      </Card>

      <Pane title={s.screenPane}>
        {busy ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <p className="flex items-center gap-2 font-medium">
                  <span
                    aria-hidden="true"
                    className={
                      phase === 'recording'
                        ? 'size-3 rounded-full bg-danger'
                        : 'size-3 rounded-full bg-line-strong'
                    }
                  />
                  <span role="status">
                    {phase === 'recording' ? s.recordingWhat(surface) : s.pausedWhat(surface)}
                  </span>
                </p>
                <p className="flex flex-wrap gap-x-3 text-sm text-ink-soft">
                  <span role="timer" className="tabular">
                    {s.elapsedOf(clockText(elapsed), clockText(MAX_RECORDING_MS))}
                  </span>
                  <span>{sound}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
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
                <Button
                  variant="primary"
                  icon={<Square aria-hidden="true" />}
                  onClick={() => recorderRef.current?.stop()}
                >
                  {s.stop}
                </Button>
              </div>
            </div>
            {canPause ? null : <p className="text-xs text-ink-faint">{s.cannotPause}</p>}
            <p className="text-xs text-ink-faint">{s.stopHint}</p>
          </div>
        ) : (
          <EmptyState
            icon={<MonitorUp aria-hidden="true" />}
            title={s.idleTitle}
            actions={
              <Button
                variant="primary"
                icon={<Circle aria-hidden="true" />}
                disabled={phase === 'starting'}
                onClick={() => void start()}
              >
                {phase === 'starting' ? s.starting : s.start}
              </Button>
            }
          >
            {s.idleText}
          </EmptyState>
        )}
      </Pane>

      {error ? <ErrorNotice error={error} /> : null}
      {warnings.map((warning) => (
        <Notice key={warning} tone="warn" role="status">
          {warning}
        </Notice>
      ))}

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
            <LazyResultBar
              status="done"
              label={s.resultBar}
              headline={s.recordingReady}
              outputs={[{ name: take.name, blob: take.result.blob }]}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => {
                  setTake(null);
                  setWarnings([]);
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
