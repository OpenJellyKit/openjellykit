'use client';

import { ImageUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { zipFiles } from '@/lib/download';
import { isAbortError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, releaseCanvas, type OutputFile } from '@/lib/files';
import { VisualShell } from '@/shells';
import { Dropzone, ErrorNotice, IconButton, Notice, Pane, useInputLimits } from '@/ui';
import {
  fileNameFor,
  resolveSize,
  SIZES,
  weakestContrast,
  ZIP_NAME,
  type FixedSizeId,
  type SizePreset,
} from './logic';
import { fields, type Options } from './options';
import { paintDesign, paintGuides } from './render';
import { s } from './strings';

const GUIDE_WIDTH = 640;

type Logo = { bitmap: ImageBitmap; name: string };

function sizeOf(values: Options): SizePreset {
  return resolveSize(values.size, values.width, values.height);
}

export default function SocialImageMaker() {
  const { checkFile } = useInputLimits();
  const [logo, setLogo] = useState<Logo | null>(null);
  const [logoError, setLogoError] = useState<unknown>(null);
  const [overflow, setOverflow] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);
  const photoRef = useRef<ImageBitmap | null>(null);
  const guidesRef = useRef<HTMLCanvasElement>(null);
  const logoAbort = useRef<AbortController | null>(null);

  useEffect(() => () => logo?.bitmap.close(), [logo]);
  useEffect(
    () => () => {
      logoAbort.current?.abort();
      logoAbort.current = null;
    },
    [],
  );

  async function loadLogo(file: File | undefined) {
    if (!file) return;
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setLogoError(tooLarge);
      return;
    }
    logoAbort.current?.abort();
    const controller = new AbortController();
    logoAbort.current = controller;
    try {
      const bitmap = await decodeBitmap(file, { signal: controller.signal });
      if (controller.signal.aborted) {
        bitmap.close();
        return;
      }
      setLogo({ bitmap, name: file.name });
      setLogoError(null);
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setLogoError(error);
    } finally {
      if (logoAbort.current === controller) logoAbort.current = null;
    }
  }

  async function buildAllSizes(values: Options): Promise<Blob> {
    const files: OutputFile[] = [];
    for (const id of Object.keys(SIZES) as FixedSizeId[]) {
      const size = SIZES[id];
      const canvas = createCanvas(size.width, size.height);
      try {
        paintDesign(context2d(canvas), values, size, {
          photo: photoRef.current,
          logo: logo?.bitmap ?? null,
        });
        files.push({ name: `${fileNameFor(id, size)}.png`, blob: await canvasToBlob(canvas) });
      } finally {
        releaseCanvas(canvas);
      }
    }
    return zipFiles(files);
  }

  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseBackground, required: false }}
      canvas={{
        size: (values) => sizeOf(values),
        filename: (values) => fileNameFor(values.size, sizeOf(values)),
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) => s.previewAlt(sizeOf(values).label, values.headline.trim()),
        draw: (context, values, { source }) => {
          photoRef.current = source;
          const size = sizeOf(values);
          const layout = paintDesign(context, values, size, {
            photo: source,
            logo: logo?.bitmap ?? null,
          });
          setOverflow(layout.overflow);
          setHasPhoto(source !== null);
          const guides = guidesRef.current;
          if (guides && size.guides.length > 0) paintGuides(guides, context.canvas, size);
        },
      }}
      exports={(values) => [
        { label: s.downloadAll, filename: ZIP_NAME, build: () => buildAllSizes(values) },
      ]}
      footer={(values) => {
        const size = sizeOf(values);
        const backgrounds =
          values.background === 'gradient' ? [values.color1, values.color2] : [values.color1];
        const contrast = hasPhoto ? 21 : weakestContrast(values.textColor, backgrounds);
        const guideHeight = Math.max(1, Math.round((size.height * GUIDE_WIDTH) / size.width));
        return (
          <>
            {overflow ? (
              <Notice tone="warn" role="status">
                {s.textTooLong}
              </Notice>
            ) : null}
            {contrast < 3 ? (
              <Notice tone="warn" role="status">
                {s.lowContrast(contrast.toFixed(1))}
              </Notice>
            ) : null}

            <Pane title={s.logo}>
              <div className="flex flex-col gap-3">
                {logo ? (
                  <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
                    <ImageUp aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{logo.name}</p>
                      <p className="font-mono text-xs text-ink-faint tabular">
                        {s.logoPixels(logo.bitmap.width, logo.bitmap.height)}
                      </p>
                    </div>
                    <IconButton
                      label={s.removeLogo}
                      icon={<X aria-hidden="true" />}
                      onClick={() => {
                        logoAbort.current?.abort();
                        logoAbort.current = null;
                        setLogo(null);
                      }}
                    />
                  </div>
                ) : (
                  <Dropzone
                    accept={['image/*']}
                    multiple={false}
                    compact
                    paste={false}
                    title={s.chooseLogo}
                    hint={s.logoHint}
                    onFiles={([file]) => void loadLogo(file)}
                  />
                )}
                {logoError ? <ErrorNotice error={logoError} /> : null}
              </div>
            </Pane>

            {values.guides && size.guides.length > 0 ? (
              <Pane title={s.safeAreas}>
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-ink-soft">{s.safeAreasIntro}</p>
                  <canvas
                    ref={guidesRef}
                    width={GUIDE_WIDTH}
                    height={guideHeight}
                    role="img"
                    aria-label={s.safeAreasAlt(size.label)}
                    className="h-auto max-h-[30rem] w-auto max-w-full self-center rounded-xs"
                  />
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-soft">
                    {size.guides.map((guide) => (
                      <li key={guide.label}>{s.guideLine(guide.label, guide.note)}</li>
                    ))}
                  </ul>
                </div>
              </Pane>
            ) : null}
          </>
        );
      }}
    />
  );
}
