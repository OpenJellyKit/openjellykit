'use client';

import { useRef } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { paintGuides, paintPhoto, paintSheet, sheetPdf } from './draw';
import {
  fileName,
  formatMm,
  mmToPx,
  PAPERS,
  photoPixels,
  sheetLayout,
  specOf,
  type Spec,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const SPEC_LABEL: Record<Options['spec'], string> = {
  us: s.us,
  uk: s.uk,
  eu: s.eu,
  ca: s.ca,
  au: s.au,
  cn: s.cn,
  jp: s.jp,
  custom: s.custom,
};

const PAPER_LABEL: Record<Options['paper'], string> = {
  '4x6': s.paper4x6,
  '5x7': s.paper5x7,
  a4: s.a4,
  letter: s.letter,
};

/** The rule, or null while custom figures contradict each other (draw reports why). */
function safeSpec(values: Options): Spec | null {
  try {
    return specOf(values);
  } catch {
    return null;
  }
}

function canvasSize(values: Options) {
  const spec = safeSpec(values);
  if (!spec) return { width: 413, height: 531 };
  if (values.layout === 'single') return photoPixels(spec);
  const sheet = sheetLayout(PAPERS[values.paper], spec);
  return { width: mmToPx(sheet.width), height: mmToPx(sheet.height) };
}

function Footer({ values }: { values: Options }) {
  const spec = safeSpec(values);
  const notes: { tone: 'info' | 'warn'; text: string }[] = [];
  if (spec && values.layout === 'single') {
    const size = photoPixels(spec);
    notes.push({
      tone: 'info',
      text: s.photoSize(size.width, size.height, formatMm(spec.width), formatMm(spec.height)),
    });
    if (values.guides) {
      notes.push({ tone: 'info', text: s.guideHelp });
      if (spec.eyes) notes.push({ tone: 'info', text: s.guideEyes });
      notes.push({ tone: 'warn', text: s.guidesOn });
    }
  }
  if (spec && values.layout === 'sheet') {
    const sheet = sheetLayout(PAPERS[values.paper], spec);
    notes.push(
      sheet.cells.length
        ? {
            tone: 'info',
            text: s.sheetCount(
              sheet.cells.length,
              s.mmSize(formatMm(spec.width), formatMm(spec.height)),
              PAPER_LABEL[values.paper],
            ),
          }
        : { tone: 'warn', text: s.sheetNone },
    );
  }
  notes.push({ tone: 'info', text: s.disclaimer });
  return (
    <div className="flex flex-col gap-2">
      {notes.map((note) => (
        <Notice key={note.text} tone={note.tone}>
          {note.text}
        </Notice>
      ))}
    </div>
  );
}

export default function PassportPhotoMaker() {
  // The shell hands the photo to `draw`; the PDF export needs it too.
  const sourceRef = useRef<ImageBitmap | null>(null);

  return (
    <VisualShell
      fields={fields}
      persist="none"
      source={{ decode: decodeBitmap, title: s.chooseAPhoto, hint: s.photoHint }}
      canvas={{
        size: (values) => canvasSize(values),
        filename: (values) => fileName(values),
        formats: ['jpeg', 'png'],
        alt: (values) => {
          const spec = safeSpec(values);
          if (values.layout === 'sheet' && spec)
            return s.altSheet(
              sheetLayout(PAPERS[values.paper], spec).cells.length,
              SPEC_LABEL[values.spec],
            );
          return s.alt(SPEC_LABEL[values.spec]);
        },
        draw: (context, values, { width, height, source }) => {
          sourceRef.current = source;
          const spec = specOf(values);
          if (!source) return;
          if (values.layout === 'sheet') {
            paintSheet(context, source, values);
            return;
          }
          paintPhoto(context, source, values, width, height);
          if (values.guides) paintGuides(context, spec, width);
        },
      }}
      exports={(values) =>
        values.layout === 'sheet'
          ? [
              {
                label: s.downloadPdf,
                filename: `${fileName(values)}.pdf`,
                mime: 'application/pdf',
                build: () => {
                  const source = sourceRef.current;
                  if (!source) throw new ToolError(s.noPhoto);
                  return sheetPdf(source, values);
                },
              },
            ]
          : []
      }
      footer={(values) => <Footer values={values} />}
    />
  );
}
