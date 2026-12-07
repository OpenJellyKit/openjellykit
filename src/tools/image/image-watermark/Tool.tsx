'use client';

import { useEffect, useRef, useState } from 'react';
import type { DecodedImage } from '@/engines/image-canvas';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { code } from '@/lib/strings';
import { FileConverterShell } from '@/shells';
import { Button, Card, Dropzone, ErrorNotice } from '@/ui';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { fields as allFields } from './options';
import { s } from './strings';

/** A logo is a small picture; this keeps a mistaken pick of a huge photo from stalling the page. */
const MAX_LOGO_BYTES = 20 * 1024 * 1024;
const MAX_LOGO_PIXELS = 4096 * 4096;

let describeChain: Promise<unknown> = Promise.resolve();

function describe(file: File, { signal }: { signal: AbortSignal }): Promise<string | undefined> {
  const next = describeChain.then(async () => {
    if (signal.aborted) return undefined;
    const { sniffBlob } = await import('@/engines/image-canvas');
    if (signal.aborted) return undefined;
    const sniffed = await sniffBlob(file);
    if (signal.aborted) return undefined;
    return sniffed?.width && sniffed.height
      ? s.dimensions(sniffed.width, sniffed.height)
      : undefined;
  });
  describeChain = next.catch(() => undefined);
  return next;
}

const ZIP_NAME = code`watermarked-images.zip`;

/** The format each choice writes ("Same as original" is not one), for offering only those. */
const TYPE_OF = { same: null, png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;
/** "Same as original" stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function ImageWatermark() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="space-y-4">
      <WritableFormatNotice format={format} />
      <Watermarker fields={format.fields} />
    </div>
  );
}

function Watermarker({ fields }: { fields: typeof allFields }) {
  const [logo, setLogo] = useState<{ name: string; image: DecodedImage } | null>(null);
  const [logoError, setLogoError] = useState<unknown>(null);
  // The shell calls `convert` later, from its own queue: it must see the logo chosen by then.
  const logoRef = useRef<ImageBitmap | null>(null);
  const logoAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    logoRef.current = logo?.image.bitmap ?? null;
    return () => {
      logoRef.current = null;
      logo?.image.close();
    };
  }, [logo]);

  useEffect(
    () => () => {
      logoAbort.current?.abort();
      logoAbort.current = null;
    },
    [],
  );

  async function chooseLogo(files: File[]) {
    const file = files[0];
    if (!file) return;
    logoAbort.current?.abort();
    const controller = new AbortController();
    logoAbort.current = controller;
    try {
      if (file.size > MAX_LOGO_BYTES) {
        throw new ToolError(s.logoTooLarge(formatBytes(MAX_LOGO_BYTES)));
      }
      const { decodeImage } = await import('@/engines/image-canvas');
      const image = await decodeImage(file, {
        maxPixels: MAX_LOGO_PIXELS,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        image.close();
        return;
      }
      setLogo({ name: file.name, image });
      setLogoError(null);
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setLogoError(error);
    } finally {
      if (logoAbort.current === controller) logoAbort.current = null;
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">{s.logoTitle}</h2>
          <p className="text-sm text-ink-soft">{s.logoHint}</p>
        </div>
        {logo ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-ink">
              {s.logoReady(logo.name, logo.image.width, logo.image.height)}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                logoAbort.current?.abort();
                logoAbort.current = null;
                setLogo(null);
              }}
            >
              {s.removeLogo}
            </Button>
          </div>
        ) : (
          <Dropzone
            compact
            paste={false}
            multiple={false}
            accept={['image/*']}
            title={s.chooseLogo}
            onFiles={(files) => void chooseLogo(files)}
          />
        )}
        {logoError ? <ErrorNotice error={logoError} /> : null}
      </Card>
      <FileConverterShell
        fields={fields}
        thumbnails
        actionLabel={s.action}
        zipName={ZIP_NAME}
        dropTitle={s.dropTitle}
        describe={describe}
        convert={async (file, options, { signal, progress }) => {
          const { watermarkFile } = await import('./stamp');
          return watermarkFile(file, options, logoRef.current, signal, progress);
        }}
      />
    </div>
  );
}
