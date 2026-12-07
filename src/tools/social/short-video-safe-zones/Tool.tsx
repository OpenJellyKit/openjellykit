'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeImage } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { canvasToBlob, context2d, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Pane,
  Readout,
  Slider,
  Spinner,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { drawSafeZones, drawSample, type FrameSource } from './draw';
import {
  SCREEN,
  buildReadout,
  checkFrameSize,
  firstFrameTime,
  formatTime,
  isVideoFile,
  platformName,
} from './logic';
import { fields } from './options';
import { s } from './strings';
import { openVideo, seekVideo, type OpenedVideo } from './video';

/*
 * No shell shows a picture with a written readout beside it and also takes a video, so this
 * tool is composed from the UI kit. The frame is drawn onto a fixed 1080 × 1920 canvas (the
 * phone screen every short-video app is laid out for); what to draw is decided in logic.ts.
 */

type Frame = FrameSource & {
  name: string;
  video: OpenedVideo | null;
  close: () => void;
};

export default function ShortVideoSafeZones() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const opening = useRef<AbortController | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [time, setTime] = useState(0);
  const [drawn, setDrawn] = useState(0);
  const settledTime = useDebouncedValue(time, 150);

  // The previous frame is released as soon as another replaces it, and when the page goes.
  useEffect(() => () => frame?.close(), [frame]);
  useEffect(
    () => () => {
      opening.current?.abort();
      opening.current = null;
    },
    [],
  );

  const hasFrame = frame !== null;
  useEffect(() => {
    const canvas = canvasRef.current;
    return () => releaseCanvas(canvas);
  }, [hasFrame]);

  function begin(): AbortSignal {
    opening.current?.abort();
    const controller = new AbortController();
    opening.current = controller;
    setError(null);
    return controller.signal;
  }

  async function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refused = checkFile(file);
    if (refused) {
      opening.current?.abort();
      opening.current = null;
      setBusy(false);
      setError(refused);
      return;
    }
    const signal = begin();
    setBusy(true);
    try {
      if (isVideoFile(file.name, file.type)) {
        const opened = await openVideo(file, signal);
        let start = 0;
        try {
          if (signal.aborted) {
            opened.close();
            return;
          }
          checkFrameSize(opened.width, opened.height);
          start = firstFrameTime(opened.duration);
          await seekVideo(opened.video, start, signal);
          if (signal.aborted) {
            opened.close();
            return;
          }
        } catch (failure) {
          opened.close();
          throw failure;
        }
        setTime(start);
        setFrame({
          image: opened.video,
          width: opened.width,
          height: opened.height,
          name: file.name,
          video: opened,
          close: opened.close,
        });
      } else {
        const decoded = await decodeImage(file, { signal });
        if (signal.aborted) {
          decoded.close();
          return;
        }
        try {
          checkFrameSize(decoded.width, decoded.height);
        } catch (failure) {
          decoded.close();
          throw failure;
        }
        if (signal.aborted) {
          decoded.close();
          return;
        }
        setFrame({
          image: decoded.bitmap,
          width: decoded.width,
          height: decoded.height,
          name: file.name,
          video: null,
          close: decoded.close,
        });
      }
    } catch (failure) {
      if (!signal.aborted) setError(failure);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function trySample() {
    begin();
    setBusy(false);
    const canvas = document.createElement('canvas');
    canvas.width = SCREEN.width;
    canvas.height = SCREEN.height;
    try {
      drawSample(context2d(canvas));
    } catch (failure) {
      releaseCanvas(canvas);
      setError(failure);
      return;
    }
    setFrame({
      image: canvas,
      width: canvas.width,
      height: canvas.height,
      name: s.sampleName,
      video: null,
      close: () => releaseCanvas(canvas),
    });
  }

  // Moving the time slider seeks the player; the frame is redrawn once it has arrived.
  useEffect(() => {
    const video = frame?.video;
    if (!video) return;
    const controller = new AbortController();
    seekVideo(video.video, settledTime, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setDrawn((n) => n + 1);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure);
      });
    return () => controller.abort();
  }, [frame, settledTime]);

  const { platform, fit, labels, shade } = values;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame) return;
    let active = true;
    try {
      if (canvas.width !== SCREEN.width || canvas.height !== SCREEN.height) {
        canvas.width = SCREEN.width;
        canvas.height = SCREEN.height;
      }
      drawSafeZones(context2d(canvas), frame, { platform, fit, labels, shade });
    } catch (failure) {
      // Only a browser that hands out no drawing surface gets here; say so after this render.
      queueMicrotask(() => {
        if (active) setError(failure);
      });
    }
    return () => {
      active = false;
    };
  }, [frame, platform, fit, labels, shade, drawn]);

  const readout = useMemo(
    () => (frame ? buildReadout(frame.width, frame.height, { platform, fit }) : null),
    [frame, platform, fit],
  );

  const duration = frame?.video?.duration ?? 0;
  const canPickTime = Number.isFinite(duration) && duration > 0;

  return (
    <ToolLayout>
      <Card className="py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Dropzone
          className="min-w-0 flex-1"
          accept={runtime?.files?.accept}
          multiple={false}
          compact={frame !== null}
          title={frame ? s.chooseAnother : s.dropTitle}
          hint={frame ? frame.name : s.dropHint}
          onFiles={(files) => void take(files)}
        />
        {frame ? null : (
          <Button variant="secondary" onClick={trySample}>
            <Sparkles aria-hidden="true" className="size-4" />
            {s.trySample}
          </Button>
        )}
      </div>

      {error ? <ErrorNotice error={error} /> : null}

      {busy ? (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
          <Spinner />
          {s.opening}
        </p>
      ) : null}

      {frame && readout ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            title={s.preview}
            actions={
              <DownloadButton
                filename={code`safe-zones.png`}
                label={s.downloadPng}
                content={async () => {
                  const canvas = canvasRef.current;
                  if (!canvas) throw new ToolError(s.emptyTitle);
                  return canvasToBlob(canvas, 'image/png');
                }}
              />
            }
          >
            <div className="flex flex-col gap-4">
              <canvas
                ref={canvasRef}
                width={SCREEN.width}
                height={SCREEN.height}
                role="img"
                aria-label={s.previewAlt(platformName(platform))}
                className="mx-auto h-auto max-h-[70vh] w-auto max-w-full rounded-md border border-line"
              />
              {frame.video && canPickTime ? (
                <Slider
                  label={s.frameAt}
                  value={time}
                  min={0}
                  max={Math.floor(duration * 10) / 10}
                  step={0.1}
                  unit={s.seconds}
                  hint={s.timeOf(formatTime(time), formatTime(duration))}
                  onChange={setTime}
                />
              ) : null}
            </div>
          </Pane>
          <Pane title={s.details}>
            <Readout data={readout} />
          </Pane>
        </div>
      ) : busy ? null : (
        <EmptyState title={s.emptyTitle}>{s.emptyHint}</EmptyState>
      )}
    </ToolLayout>
  );
}
