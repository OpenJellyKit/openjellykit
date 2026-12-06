'use client';

import { useEffect, useRef, useState } from 'react';
import {
  decodeBitmap,
  decodeImage,
  LARGE_CANVAS_PIXELS,
  maxCanvasPixels,
  type DecodedImage,
} from '@/engines/image-canvas';
import { withRotation } from '@/engines/image-text-layer';
import { isAbortError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { VisualShell } from '@/shells';
import { Button, Card, Dropzone, ErrorNotice, Notice, useInputLimits } from '@/ui';
import { compositeOperation, FILE_NAME, planOverlay, type Blend } from './logic';
import { BLEND_LABELS, fields } from './options';
import { s } from './strings';

const EXPLAIN: Record<Blend, string> = {
  normal: s.explainNormal,
  multiply: s.explainMultiply,
  screen: s.explainScreen,
  overlay: s.explainOverlay,
  darken: s.explainDarken,
  lighten: s.explainLighten,
  'color-dodge': s.explainColorDodge,
  'color-burn': s.explainColorBurn,
  'hard-light': s.explainHardLight,
  'soft-light': s.explainSoftLight,
  difference: s.explainDifference,
  exclusion: s.explainExclusion,
  hue: s.explainHue,
  saturation: s.explainSaturation,
  color: s.explainColor,
  luminosity: s.explainLuminosity,
};

export default function ImageOverlay() {
  const { checkFile } = useInputLimits();
  const [topImage, setTopImage] = useState<{ name: string; image: DecodedImage } | null>(null);
  const [topError, setTopError] = useState<unknown>(null);
  const [scaledNote, setScaledNote] = useState('');
  // Notes describe the last base drawn; a picture the shell has let go of reads 0 × 0.
  const [drawnBase, setDrawnBase] = useState<ImageBitmap | null>(null);
  const topAbort = useRef<AbortController | null>(null);

  useEffect(() => () => topImage?.image.close(), [topImage]);
  useEffect(
    () => () => {
      topAbort.current?.abort();
      topAbort.current = null;
    },
    [],
  );

  async function chooseTop(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setTopError(refusal);
      return;
    }
    topAbort.current?.abort();
    const controller = new AbortController();
    topAbort.current = controller;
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
      setTopImage({ name: file.name, image });
      setTopError(null);
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setTopError(error);
    } finally {
      if (topAbort.current === controller) topAbort.current = null;
    }
  }

  const topBitmap = topImage?.image.bitmap ?? null;

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">{s.topTitle}</h2>
          <p className="text-sm text-ink-soft">{s.topHint}</p>
        </div>
        {topImage ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-ink">
              {s.topReady(topImage.name, topImage.image.width, topImage.image.height)}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                topAbort.current?.abort();
                topAbort.current = null;
                setTopImage(null);
              }}
            >
              {s.removeTop}
            </Button>
          </div>
        ) : (
          <Dropzone
            compact
            paste={false}
            multiple={false}
            accept={['image/*']}
            title={s.chooseTop}
            onFiles={(files) => void chooseTop(files)}
          />
        )}
        {topError ? <ErrorNotice error={topError} /> : null}
      </Card>
      <VisualShell
        fields={fields}
        source={{ decode: decodeBitmap, title: s.chooseBase, hint: s.baseHint }}
        canvas={{
          size: (values, source) =>
            source
              ? planOverlay(source, topBitmap, values, maxCanvasPixels())
              : { width: 1, height: 1 },
          filename: FILE_NAME,
          formats: ['png', 'jpeg', 'webp'],
          alt: (values) => s.alt(BLEND_LABELS[values.blend], formatNumber(values.opacity, 0)),
          draw: (context, values, { width, height, source }) => {
            if (!source) return;
            const plan = planOverlay(source, topBitmap, values, maxCanvasPixels());
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            context.drawImage(source, 0, 0, width, height);
            const place = plan.top;
            if (topBitmap && place && values.opacity > 0) {
              context.save();
              context.globalAlpha = Math.min(1, Math.max(0, values.opacity / 100));
              context.globalCompositeOperation = compositeOperation(values.blend);
              withRotation(context, { x: place.centerX, y: place.centerY }, place.rotation, () => {
                context.drawImage(
                  topBitmap,
                  -place.width / 2,
                  -place.height / 2,
                  place.width,
                  place.height,
                );
              });
              context.restore();
            }
            setDrawnBase(source);
            setScaledNote(plan.scale < 1 ? s.scaledDown(plan.width, plan.height) : '');
          },
        }}
        footer={(values) =>
          (drawnBase?.width ?? 0) > 0 ? (
            <div className="space-y-2">
              {topBitmap ? (
                <Notice role="status">{EXPLAIN[values.blend]}</Notice>
              ) : (
                <Notice role="status">{s.noTopYet}</Notice>
              )}
              {scaledNote ? <Notice role="status">{scaledNote}</Notice> : null}
            </div>
          ) : null
        }
      />
    </div>
  );
}
