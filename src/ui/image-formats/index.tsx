'use client';

/*
 * Image formats this browser really writes. Safari shows WebP but cannot write it, Chromium cannot
 * write AVIF: a tool offers only what works here, starts from the best of it, and says what it
 * left out. The probe (`writableImageTypes` from `@/lib/files`, which the image-canvas engine
 * answers from too) runs once per visit and is light enough for any page that exports an image.
 */

import { useEffect, useMemo, useState } from 'react';
import { narrowSelect, type Fields, type SelectField } from '@/lib/fields';
import {
  likelyWritableImageTypes,
  writableImageTypes,
  type CanvasImageType as EncodeType,
} from '@/lib/files';
import { s } from '@/strings/ui/image-formats';
import { Notice, useToolRuntime } from '@/ui';

/**
 * The formats this browser writes, or null for the moment before the first probe answers (and
 * while `enabled` is false, when nothing is probed). On a page the first render already has an
 * answer from a synchronous probe, so the tool appears whole instead of a moment later, pushing
 * the page down; the asynchronous probe, which writes the way the tools do, confirms it and
 * replaces it in the rare browser where the two disagree.
 */
export function useEncodeTypes(enabled = true): readonly EncodeType[] | null {
  const [found, setFound] = useState(() => (enabled ? likelyWritableImageTypes() : null));
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void writableImageTypes().then((types) => {
      if (live) setFound((current) => (sameTypes(current, types) ? current : types));
    });
    return () => {
      live = false;
    };
  }, [enabled]);
  return enabled ? found : null;
}

function sameTypes(a: readonly EncodeType[] | null, b: readonly EncodeType[]): boolean {
  return a !== null && a.length === b.length && a.every((type, index) => type === b[index]);
}

export type WritableFormat<F extends Fields> = {
  /** The fields with the format choice narrowed to what this browser writes. Null until known. */
  fields: F | null;
  /** Formats the choice would offer that this browser cannot write, in the field's order. */
  unwritable: EncodeType[];
  /** A format a preset starts from that cannot be written here, and the label of the one used. */
  replaced: { asked: EncodeType; used: string } | null;
};

/**
 * Narrows the choice `fields[key]` to the formats this browser writes. `typeOf` maps each option
 * to the format it writes, or null for one that is not a format of its own ("Same as original"),
 * which is always kept. The starting choice is the first writable one in `preferred`. Pass
 * module-level constants: the result is recomputed when an argument changes.
 */
export function useWritableFormat<F extends Fields>(
  fields: F,
  key: keyof F & string,
  typeOf: Readonly<Record<string, EncodeType | null>>,
  preferred: readonly string[],
): WritableFormat<F> {
  const writable = useEncodeTypes();
  const asked = useToolRuntime()?.initialValues?.[key];
  return useMemo(() => {
    const choice = fields[key] as SelectField | undefined;
    if (!writable || !choice || choice.kind !== 'select') {
      return { fields: writable ? fields : null, unwritable: [], replaced: null };
    }
    const writes = (value: string) => {
      const type = typeOf[value];
      return type === null || type === undefined || writable.includes(type);
    };
    const narrowed = narrowSelect(choice, writes, preferred.find(writes));
    const unwritable: EncodeType[] = [];
    for (const option of choice.options) {
      const type = typeOf[option.value];
      if (type && !writable.includes(type)) unwritable.push(type);
    }
    const askedType = typeof asked === 'string' ? typeOf[asked] : null;
    const used = narrowed.options.find((option) => option.value === narrowed.default);
    const replaced =
      askedType && !writable.includes(askedType) && used
        ? { asked: askedType, used: used.label }
        : null;
    return { fields: { ...fields, [key]: narrowed }, unwritable, replaced };
  }, [fields, key, typeOf, preferred, writable, asked]);
}

/** What a format is called ("WebP"). */
export function formatLabel(type: EncodeType): string {
  return s.formatName(type);
}

/** Says, before any work, which formats are left out here, or what a preset's format became. */
export function WritableFormatNotice({
  format,
}: {
  format: Pick<WritableFormat<Fields>, 'unwritable' | 'replaced'>;
}) {
  if (format.replaced) {
    return (
      <Notice tone="warn">
        {s.replaced(formatLabel(format.replaced.asked), format.replaced.used)}
      </Notice>
    );
  }
  const labels = format.unwritable.map(formatLabel);
  const last = labels.pop();
  if (last === undefined) return null;
  const list = labels.length > 0 ? s.both(labels.join(', '), last) : last;
  return <Notice tone="info">{s.notOffered(list, format.unwritable.length)}</Notice>;
}
