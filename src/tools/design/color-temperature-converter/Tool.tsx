'use client';

import { CalculatorShell } from '@/shells';
import { formatNumber } from '@/lib/format';
import { calculate, strip, swatchHex } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ColorTemperatureConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
      formExtra={({ values, set }) => (
        <fieldset className="flex flex-col gap-2">
          <legend className="label-caps mb-1 text-ink-soft">{s.stripTitle}</legend>
          <p className="text-sm text-ink-soft">{s.stripHint}</p>
          {/* The swatch colors are the tool's output, so they are inline styles. */}
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1">
            {strip(values.locus).map((swatch) => {
              const kelvin = formatNumber(swatch.kelvin, 0);
              const current = swatch.kelvin === values.kelvin;
              return (
                <li key={swatch.kelvin}>
                  <button
                    type="button"
                    aria-pressed={current}
                    onClick={() => set('kelvin', swatch.kelvin)}
                    className="flex min-h-11 w-full flex-col items-start justify-end rounded-sm border border-line px-1.5 py-1 font-mono text-xs aria-pressed:outline aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-accent"
                    style={{ background: swatch.hex, color: swatch.ink }}
                  >
                    <span>
                      {s.stripItem(kelvin)}
                      <span className="sr-only">{s.stripItemHex(swatch.hex)}</span>
                    </span>
                    {current ? <span className="font-semibold">{s.current}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      resultExtra={(values) => {
        const hex = swatchHex(values);
        if (!hex) return null;
        return (
          <figure className="mt-4 overflow-hidden rounded-md border border-line">
            <figcaption className="label-caps border-b border-line bg-sunken px-3 py-1.5 text-ink-soft">
              {s.swatch}
            </figcaption>
            <div
              role="img"
              aria-label={s.swatchOf(formatNumber(values.kelvin, 0), hex)}
              className="h-28 w-full"
              style={{ background: hex }}
            />
          </figure>
        );
      }}
    />
  );
}
