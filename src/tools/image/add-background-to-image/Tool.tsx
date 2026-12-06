'use client';

import { useEffect, useRef, useState } from 'react';
import {
  decodeImage,
  LARGE_CANVAS_PIXELS,
  maxCanvasPixels,
  releaseCanvas,
  type DecodedImage,
} from '@/engines/image-canvas';
import { isAbortError } from '@/lib/errors';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { VisualShell } from '@/shells';
import { Button, Card, Dropzone, ErrorNotice, Notice, useInputLimits } from '@/ui';
import {
  countTransparent,
  featherAlpha,
  featherSigma,
  FILE_NAME,
  gradientGeometry,
  placePhoto,
  planBackground,
} from './logic';
import { fields } from './options';
import { s } from './strings';

type Layer = { key: string; source: ImageBitmap; canvas: CanvasLike; opaque: boolean };

/** The cut-out at its drawn size, feathered: rebuilt only when the picture, size or level changes. */
function buildLayer(source: ImageBitmap, width: number, height: number, sigma: number): Layer {
  const canvas = createCanvas(width, height);
  const context = context2d(canvas);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  const opaque = countTransparent(pixels.data).transparent === 0;
  if (sigma > 0 && !opaque) {
    featherAlpha(pixels.data, width, height, sigma);
    context.putImageData(pixels, 0, 0);
  }
  return { key: `${width}x${height}@${sigma}`, source, canvas, opaque };
}

export default function AddBackgroundToImage() {
  const { checkFile } = useInputLimits();
  const [photo, setPhoto] = useState<{ name: string; image: DecodedImage } | null>(null);
  const [photoError, setPhotoError] = useState<unknown>(null);
  const [opaque, setOpaque] = useState(false);
  const [scaledNote, setScaledNote] = useState('');
  const [needsPhoto, setNeedsPhoto] = useState(false);
  const layer = useRef<Layer | null>(null);
  const photoAbort = useRef<AbortController | null>(null);
  // Notes describe the last picture drawn; a picture the shell has let go of reads 0 × 0.
  const [drawnSource, setDrawnSource] = useState<ImageBitmap | null>(null);

  useEffect(() => () => photo?.image.close(), [photo]);
  useEffect(
    () => () => {
      photoAbort.current?.abort();
      photoAbort.current = null;
      if (layer.current) releaseCanvas(layer.current.canvas);
      layer.current = null;
    },
    [],
  );

  async function choosePhoto(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setPhotoError(refusal);
      return;
    }
    photoAbort.current?.abort();
    const controller = new AbortController();
    photoAbort.current = controller;
    try {
      // Up to 100 MP is taken and drawn scaled; the canvas limit applies to the result, not this.
      const image = await decodeImage(file, {
        maxPixels: LARGE_CANVAS_PIXELS,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        image.close();
        return;
      }
      setPhoto({ name: file.name, image });
      setPhotoError(null);
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setPhotoError(error);
    } finally {
      if (photoAbort.current === controller) photoAbort.current = null;
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">{s.photoTitle}</h2>
          <p className="text-sm text-ink-soft">{s.photoHint}</p>
        </div>
        {photo ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-ink">
              {s.photoReady(photo.name, photo.image.width, photo.image.height)}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                photoAbort.current?.abort();
                photoAbort.current = null;
                setPhoto(null);
              }}
            >
              {s.removePhoto}
            </Button>
          </div>
        ) : (
          <Dropzone
            compact
            paste={false}
            multiple={false}
            accept={['image/*']}
            title={s.choosePhoto}
            onFiles={(files) => void choosePhoto(files)}
          />
        )}
        {photoError ? <ErrorNotice error={photoError} /> : null}
      </Card>
      <VisualShell
        fields={fields}
        source={{ title: s.chooseCutout, hint: s.cutoutHint }}
        canvas={{
          size: (values, source) =>
            source ? planBackground(source, values, maxCanvasPixels()) : { width: 1, height: 1 },
          filename: FILE_NAME,
          formats: ['png', 'jpeg', 'webp'],
          alt: (values) =>
            values.fill === 'gradient'
              ? s.altGradient
              : values.fill === 'photo'
                ? s.altPhoto
                : s.altColor,
          draw: (context, values, { width, height, source }) => {
            if (!source) return;
            const plan = planBackground(source, values, maxCanvasPixels());
            const backdrop = values.fill === 'photo' ? (photo?.image.bitmap ?? null) : null;

            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            if (values.fill === 'gradient') {
              const geometry = gradientGeometry({ width, height }, values.direction);
              const gradient =
                geometry.kind === 'radial'
                  ? context.createRadialGradient(
                      geometry.cx,
                      geometry.cy,
                      0,
                      geometry.cx,
                      geometry.cy,
                      geometry.radius,
                    )
                  : context.createLinearGradient(
                      geometry.x0,
                      geometry.y0,
                      geometry.x1,
                      geometry.y1,
                    );
              gradient.addColorStop(0, values.from);
              gradient.addColorStop(1, values.to);
              context.fillStyle = gradient;
              context.fillRect(0, 0, width, height);
            } else {
              context.fillStyle = values.color;
              context.fillRect(0, 0, width, height);
            }
            if (backdrop) {
              const place = placePhoto(
                { width: backdrop.width, height: backdrop.height },
                { width, height },
                values.photoFit,
              );
              context.drawImage(backdrop, place.x, place.y, place.width, place.height);
            }

            const { picture } = plan;
            const sigma = featherSigma(picture, values.feather);
            const key = `${picture.width}x${picture.height}@${sigma}`;
            let current = layer.current;
            if (!current || current.source !== source || current.key !== key) {
              if (current) releaseCanvas(current.canvas);
              current = buildLayer(source, picture.width, picture.height, sigma);
              layer.current = current;
            }
            context.drawImage(current.canvas, picture.x, picture.y);

            setDrawnSource(source);
            setOpaque(current.opaque);
            setScaledNote(plan.scale < 1 ? s.scaledDown(plan.width, plan.height) : '');
            setNeedsPhoto(values.fill === 'photo' && !backdrop);
          },
        }}
        footer={() =>
          (drawnSource?.width ?? 0) > 0 && (opaque || scaledNote || needsPhoto) ? (
            <div className="space-y-2">
              {needsPhoto ? <Notice role="status">{s.noPhotoYet}</Notice> : null}
              {opaque ? (
                <Notice tone="warn" role="status">
                  {s.opaque}
                </Notice>
              ) : null}
              {scaledNote ? <Notice role="status">{scaledNote}</Notice> : null}
            </div>
          ) : null
        }
      />
    </div>
  );
}
