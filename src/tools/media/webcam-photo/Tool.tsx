'use client';

import { Camera, CameraOff, SwitchCamera, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  captureProblem,
  detectCapture,
  fitFrame,
  grabFrame,
  listDevices,
  openStream,
  watchDevices,
  type CaptureDevice,
  type CaptureHandle,
  type Facing,
} from '@/engines/media-capture';
import { zipFiles } from '@/lib/download';
import { isAbortError, ToolError } from '@/lib/errors';
import { canvasToBlob, releaseCanvas } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import { code } from '@/lib/strings';
import {
  Button,
  Card,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Select,
  ToolLayout,
  useFieldValues,
  useObjectUrl,
} from '@/ui';
import {
  MAX_PHOTOS,
  cameraRequest,
  countdownSteps,
  otherFacing,
  photoEncoding,
  photoName,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * A custom layout on the media-capture engine. The camera opens only from a
 * tap (iOS needs that); its tracks end when it is turned off, when another
 * camera is chosen (phones cannot run two at once), when the page is left
 * and on unmount. Photos are drawn from the video at the camera's own
 * resolution, not the size of the preview.
 */

type Phase = 'off' | 'starting' | 'live';
type Photo = { id: number; name: string; blob: Blob; width: number; height: number };

function PhotoCard({
  photo,
  index,
  onDelete,
}: {
  photo: Photo;
  index: number;
  onDelete: () => void;
}) {
  const url = useObjectUrl(photo.blob);
  return (
    <figure className="flex flex-col gap-2 rounded-md border border-line p-2">
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-sm bg-sunken">
        {url ? (
          <img
            src={url}
            alt={s.photoAlt(index + 1, photo.width, photo.height)}
            className="max-h-full max-w-full object-contain"
          />
        ) : null}
      </div>
      <figcaption className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-ink-soft tabular">
          {s.photoCaption(photo.width, photo.height, formatBytes(photo.blob.size))}
        </span>
        <span className="flex shrink-0 items-center">
          <DownloadButton filename={photo.name} content={photo.blob} />
          <IconButton
            label={s.delete(photo.name)}
            icon={<Trash2 aria-hidden="true" />}
            size="sm"
            onClick={onDelete}
          />
        </span>
      </figcaption>
    </figure>
  );
}

export default function WebcamPhoto() {
  const { values, set } = useFieldValues(fields);
  const [problem] = useState(() => captureProblem(detectCapture(), { userMedia: true }));
  const [phase, setPhase] = useState<Phase>('off');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [cameras, setCameras] = useState<CaptureDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [facing, setFacing] = useState<Facing>('user');
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [counting, setCounting] = useState<number | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);

  const handleRef = useRef<CaptureHandle | null>(null);
  const openingRef = useRef<AbortController | null>(null);
  const countdownRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const nextId = useRef(1);

  const cancelCountdown = useCallback(() => {
    if (countdownRef.current !== null) clearTimeout(countdownRef.current);
    countdownRef.current = null;
    setCounting(null);
  }, []);

  const cameraOff = useCallback(() => {
    cancelCountdown();
    openingRef.current?.abort();
    openingRef.current = null;
    handleRef.current?.stop();
    handleRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setFrame(null);
  }, [cancelCountdown]);

  useEffect(() => {
    if (problem) return;
    let active = true;
    void listDevices().then((list) => {
      if (active) setCameras(list.cameras);
    });
    const unwatch = watchDevices((list) => setCameras(list.cameras));
    return () => {
      active = false;
      unwatch();
      cameraOff();
    };
  }, [problem, cameraOff]);

  async function turnOn(options: Pick<Options, 'resolution'>, device: string, face: Facing) {
    cameraOff();
    setError(null);
    setNotice(null);
    setPhase('starting');
    const opening = new AbortController();
    openingRef.current = opening;
    try {
      const handle = await openStream(cameraRequest(options, device || undefined, face), {
        signal: opening.signal,
      });
      openingRef.current = null;
      handleRef.current = handle;
      handle.stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (handleRef.current !== handle) return;
        cameraOff();
        setPhase('off');
        setNotice(s.cameraEnded);
      });
      const video = videoRef.current;
      if (video) {
        video.srcObject = handle.stream;
        void video.play().catch(() => {});
      }
      setPhase('live');
      setCameras((await listDevices()).cameras);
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

  async function capture() {
    const video = videoRef.current;
    const canvas = video ? grabFrame(video, { mirror: values.saveMirrored }) : null;
    if (!video || !canvas) {
      setError(new ToolError(s.noFrame));
      return;
    }
    const { width, height } = canvas;
    const scaled = fitFrame(video.videoWidth, video.videoHeight).scaled;
    const encoding = photoEncoding(values);
    try {
      const blob = await canvasToBlob(canvas, encoding.type, encoding.quality);
      const at = new Date();
      const id = nextId.current;
      nextId.current += 1;
      setPhotos((previous) => [
        ...previous,
        {
          id,
          blob,
          width,
          height,
          name: photoName(
            at,
            encoding.extension,
            previous.map((photo) => photo.name),
          ),
        },
      ]);
      setStatus(s.taken(photos.length + 1));
      setNotice(scaled ? s.scaledDown : null);
    } catch (caught) {
      setError(caught);
    } finally {
      releaseCanvas(canvas);
    }
  }

  function takePhoto() {
    setError(null);
    if (photos.length >= MAX_PHOTOS) {
      setNotice(s.full(MAX_PHOTOS));
      return;
    }
    const steps = countdownSteps(values.countdown);
    if (steps.length === 0) {
      void capture();
      return;
    }
    const tick = (index: number) => {
      const step = steps[index];
      if (step === undefined) {
        countdownRef.current = null;
        setCounting(null);
        void capture();
        return;
      }
      setCounting(step);
      countdownRef.current = setTimeout(() => tick(index + 1), 1000);
    };
    tick(0);
  }

  function chooseCamera(next: string) {
    setDeviceId(next);
    if (phase === 'live') void turnOn(values, next, facing);
  }

  function switchCamera() {
    const next = otherFacing(facing);
    setFacing(next);
    setDeviceId('');
    void turnOn(values, '', next);
  }

  if (problem) {
    return (
      <ToolLayout>
        <ErrorNotice error={problem} />
        <Notice>{s.privacy}</Notice>
      </ToolLayout>
    );
  }

  const live = phase === 'live';

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm
          fields={fields}
          values={values}
          layout="row"
          onChange={(key, value) => {
            set(key, value);
            if (key === 'resolution' && live) {
              void turnOn({ resolution: value as Options['resolution'] }, deviceId, facing);
            }
          }}
        />
        {cameras.length > 1 ? (
          <Select
            label={s.camera}
            value={deviceId}
            disabled={phase === 'starting' || counting !== null}
            options={[
              { value: '', label: s.defaultCamera },
              ...cameras.map((camera) => ({ value: camera.id, label: camera.label })),
            ]}
            onChange={chooseCamera}
          />
        ) : null}
      </Card>

      <Pane
        title={s.cameraPane}
        actions={
          live ? (
            <span className="flex items-center gap-1">
              {cameras.length > 1 ? (
                <IconButton
                  label={s.switchCamera}
                  icon={<SwitchCamera aria-hidden="true" />}
                  size="sm"
                  disabled={counting !== null}
                  onClick={switchCamera}
                />
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                icon={<CameraOff aria-hidden="true" />}
                onClick={turnOff}
              >
                {s.turnOff}
              </Button>
            </span>
          ) : null
        }
      >
        <div className={live ? 'flex flex-col gap-4' : 'hidden'}>
          <div className="relative flex justify-center overflow-hidden rounded-md bg-sunken">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              aria-label={s.previewLabel}
              onLoadedMetadata={readFrameSize}
              onResize={readFrameSize}
              className="block max-h-[70vh] w-full object-contain"
              style={{ transform: values.mirror ? code`scaleX(-1)` : undefined }}
            />
            {counting !== null ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center text-7xl font-semibold text-on-accent tabular"
              >
                <span className="rounded-lg bg-accent/80 px-6 py-2">{counting}</span>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-soft tabular">
              {frame ? s.frameSize(frame.width, frame.height) : null}
            </p>
            <div className="flex flex-wrap gap-2">
              {counting !== null ? (
                <Button icon={<X aria-hidden="true" />} onClick={cancelCountdown}>
                  {s.cancel}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={<Camera aria-hidden="true" />}
                  disabled={!frame}
                  onClick={takePhoto}
                >
                  {s.takePhoto}
                </Button>
              )}
            </div>
          </div>
        </div>
        {live ? null : (
          <EmptyState
            icon={<Camera aria-hidden="true" />}
            title={s.offTitle}
            actions={
              <Button
                variant="primary"
                icon={<Camera aria-hidden="true" />}
                disabled={phase === 'starting'}
                onClick={() => void turnOn(values, deviceId, facing)}
              >
                {phase === 'starting' ? s.starting : s.turnOn}
              </Button>
            }
          >
            {s.offText}
          </EmptyState>
        )}
      </Pane>

      <p role="status" className="sr-only">
        {counting !== null ? s.countingDown(counting) : status}
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {notice ? (
        <Notice tone="warn" role="status">
          {notice}
        </Notice>
      ) : null}

      <Pane
        title={s.photosPane}
        actions={
          photos.length > 0 ? (
            <span className="flex items-center gap-1">
              {photos.length > 1 ? (
                <DownloadButton
                  filename={code`photos.zip`}
                  content={() => zipFiles(photos)}
                  label={s.downloadAll}
                />
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => {
                  setPhotos([]);
                  setNotice(null);
                }}
              >
                {s.deleteAll}
              </Button>
            </span>
          ) : null
        }
      >
        {photos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((photo, index) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                index={index}
                onDelete={() => {
                  setPhotos((previous) => previous.filter((item) => item.id !== photo.id));
                  setNotice(null);
                }}
              />
            ))}
          </div>
        ) : (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        )}
      </Pane>

      <Notice>{s.privacy}</Notice>
    </ToolLayout>
  );
}
