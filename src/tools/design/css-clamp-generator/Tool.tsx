'use client';

import { formatLength } from '@/engines/css-length';
import { CalculatorShell } from '@/shells';
import { clampReadout, previewWidths } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

/** Largest font size drawn in the preview; bigger sizes would only overflow the pane. */
const PREVIEW_FONT_CAP = 160;

function Preview({ values }: { values: Inputs }) {
  let rows;
  try {
    rows = previewWidths(values);
  } catch {
    return null;
  }
  const asText = values.property === 'font-size' || values.property === 'value';

  return (
    <section aria-label={s.previewTitle} className="mt-4 flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-ink">{s.previewTitle}</h3>
      {rows.map(({ viewport, px }) => {
        const width = formatLength(viewport, 'px', 0);
        const size = formatLength(px, 'px', 2);
        return (
          <figure key={viewport} className="flex flex-col gap-1 overflow-hidden">
            <figcaption className="text-xs text-ink-soft">{s.previewAt(width, size)}</figcaption>
            {asText ? (
              // The size is the tool's output, so it is applied as an inline style.
              <p
                className="overflow-hidden leading-tight break-words text-ink"
                style={{ fontSize: `${Math.min(px, PREVIEW_FONT_CAP)}px` }}
              >
                {s.sampleText}
              </p>
            ) : (
              <div
                role="img"
                aria-label={s.barLabel(width, size)}
                className="h-3 max-w-full rounded-sm bg-accent"
                style={{ width: `${px}px` }}
              />
            )}
          </figure>
        );
      })}
    </section>
  );
}

export default function CssClampGenerator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={clampReadout}
      resultExtra={(values) => <Preview values={values} />}
    />
  );
}
