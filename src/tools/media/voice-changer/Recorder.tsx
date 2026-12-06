'use client';

import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  audioConstraints,
  browserTypeSupport,
  captureFileName,
  captureProblem,
  createRecorder,
  detectCapture,
  openStream,
  pickRecordingFormat,
  type CaptureHandle,
  type RecorderController,
} from '@/engines/media-capture';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatDuration } from '@/lib/format';
import { Button, Card, ErrorNotice, Notice } from '@/ui';
import { MAX_RECORDING_BYTES, MAX_RECORDING_MINUTES } from './logic';
import { s } from './strings';

/*
 * Records a take with the media-capture engine and hands it over as a file,
 * which then goes the same way as an uploaded one. The microphone is opened
 * only from a tap (iOS needs that) and closed as soon as the take ends, the
 * component unmounts or the page is left. A browser with no microphone, or a
 * refusal, shows the engine's words; the file picker keeps working.
 */

type Phase = 'idle' | 'starting' | 'recording';

export function Recorder({
  onRecorded,
  disabled,
}: {
  onRecorded: (file: File) => void;
  disabled?: boolean;
}) {
  const [problem] = useState(() =>
    captureProblem(detectCapture(), { userMedia: true, recording: true }),
  );
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<unknown>(null);
  const [elapsed, setElapsed] = useState(0);
  const handle = useRef<CaptureHandle | null>(null);
  const recorder = useRef<RecorderController | null>(null);
  const opening = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      opening.current?.abort();
      const current = recorder.current;
      recorder.current = null;
      current?.stop();
      handle.current?.stop();
      handle.current = null;
    },
    [],
  );

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setElapsed(recorder.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function start() {
    setError(null);
    setElapsed(0);
    setPhase('starting');
    const asking = new AbortController();
    opening.current = asking;
    try {
      const opened = await openStream(
        { source: 'microphone', constraints: { audio: audioConstraints({ voice: true }) } },
        { signal: asking.signal },
      );
      handle.current = opened;
      const take = createRecorder(opened.stream, {
        kind: 'audio',
        format: pickRecordingFormat('audio', browserTypeSupport()),
        maxMs: MAX_RECORDING_MINUTES * 60_000,
        maxBytes: MAX_RECORDING_BYTES,
      });
      recorder.current = take;
      take.start();
      setPhase('recording');
      const recording = await take.done;
      opened.stop();
      handle.current = null;
      if (recorder.current !== take) return;
      recorder.current = null;
      setPhase('idle');
      if (recording.error) throw recording.error;
      if (recording.bytes === 0) throw new ToolError(s.nothingRecorded);
      const name = captureFileName(s.recordingName, recording.extension, new Date());
      onRecorded(new File([recording.blob], name, { type: recording.mimeType }));
    } catch (failure) {
      handle.current?.stop();
      handle.current = null;
      setPhase('idle');
      if (!isAbortError(failure)) setError(failure);
    } finally {
      if (opening.current === asking) opening.current = null;
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-sm font-semibold">{s.recordTitle}</h2>
      <p className="text-sm text-ink-soft">{s.recordHint}</p>
      {problem ? (
        <ErrorNotice error={problem} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {phase === 'recording' ? (
            <Button
              variant="danger"
              icon={<Square aria-hidden="true" />}
              onClick={() => recorder.current?.stop()}
            >
              {s.stop}
            </Button>
          ) : (
            <Button
              icon={<Mic aria-hidden="true" />}
              disabled={disabled || phase === 'starting'}
              onClick={() => void start()}
            >
              {s.record}
            </Button>
          )}
          {phase === 'starting' ? (
            <span className="text-sm text-ink-soft">{s.starting}</span>
          ) : null}
          {phase === 'recording' ? (
            <>
              {/* Announced once; the clock beside it is a timer, which is not read out every second. */}
              <Notice tone="info" role="status">
                {s.recording}
              </Notice>
              <span role="timer" className="text-sm text-ink-soft tabular">
                {formatDuration(elapsed / 1000)}
              </span>
            </>
          ) : null}
        </div>
      )}
      {error ? <ErrorNotice error={error} /> : null}
      <p className="text-xs text-ink-soft">{s.recordingLimit(MAX_RECORDING_MINUTES)}</p>
    </Card>
  );
}
