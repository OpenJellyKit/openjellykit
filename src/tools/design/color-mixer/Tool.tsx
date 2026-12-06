'use client';

import { CalculatorShell } from '@/shells';
import { mixColors, mixReadout, mixScale } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function Swatches({ values }: { values: Options }) {
  let mixed: string;
  let scale: string[];
  try {
    mixed = mixColors(values).hex;
    scale = mixScale(values).map((color) => color.hex);
  } catch {
    // The readout already shows why there is no mix.
    return null;
  }
  return (
    <div className="flex flex-col gap-3">
      {/* Swatch colors are data, so they are inline styles rather than tokens. */}
      <div
        role="img"
        aria-label={s.swatch(mixed)}
        className="h-20 w-full rounded-md border border-line"
        style={{ background: mixed }}
      />
      <div
        role="list"
        aria-label={s.scaleLabel}
        className="flex h-10 overflow-hidden rounded-md border border-line"
      >
        {scale.map((hex, index) => (
          <div
            key={`${index}-${hex}`}
            role="listitem"
            aria-label={s.scaleSwatch(index + 1, hex)}
            className="min-w-0 flex-1"
            style={{ background: hex }}
          />
        ))}
      </div>
    </div>
  );
}

export default function ColorMixer() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={(values) => mixReadout(values)}
      resultExtra={(values) => <Swatches values={values} />}
    />
  );
}
