'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { effectiveDpi, formatDpi, formatOf, readDensity, setDpi } from './logic';
import { fields } from './options';
import { s } from './strings';

/** The DPI a file records now, read from its first few hundred kilobytes. */
async function describe(file: File): Promise<string> {
  const bytes = await readBytes(file.slice(0, 512 * 1024));
  try {
    const dpi = effectiveDpi(readDensity(bytes));
    if (!dpi) return s.currentNone;
    return dpi.x === dpi.y
      ? s.current(formatDpi(dpi.x))
      : s.currentAspect(formatDpi(dpi.x), formatDpi(dpi.y));
  } catch {
    // A header cut short by the slice, or a file the conversion will refuse with its own message.
    return formatOf(bytes) ? '' : s.notSupported;
  }
}

export default function ImageDpiChanger() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="dpi-changed-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        const result = setDpi(bytes, options.dpi);
        const type = formatOf(result.bytes) === 'png' ? 'image/png' : 'image/jpeg';
        return { name: file.name, blob: bytesToBlob(result.bytes, type) };
      }}
    />
  );
}
