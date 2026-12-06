'use client';

import { CalculatorShell } from '@/shells';
import { convertColor, colorReadout, type ConvertedColor } from './logic';
import { s } from './strings';
import { fields } from './options';

function preview(input: string): ConvertedColor | null {
  try {
    return convertColor(input);
  } catch {
    return null;
  }
}

export default function ColorConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.color}
      resultTitle={s.conversions}
      compute={(values) => colorReadout(values.color)}
      formExtra={({ values, set }) => {
        const color = preview(values.color);
        const hex = color ? color.hex.slice(0, 7) : null;
        return (
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label={s.pickAColor}
              value={hex ?? '#000000'}
              onChange={(event) => set('color', event.target.value)}
              className="size-11 shrink-0 cursor-pointer rounded-md border border-field bg-surface p-0.5"
            />
            <div
              role="img"
              aria-label={hex ? s.swatchOf(hex) : s.noValidColor}
              className="checker h-11 min-w-0 flex-1 overflow-hidden rounded-md border border-line"
            >
              {/* The swatch color is data, so it is an inline style rather than a token.
                  It is the converted color, not the typed text: a browser rejects bare
                  hex digits and would leave the previous color showing. */}
              <div className="size-full" style={{ background: color?.css ?? 'transparent' }} />
            </div>
          </div>
        );
      }}
    />
  );
}
