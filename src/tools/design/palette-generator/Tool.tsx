'use client';

import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { buildPalette, toCss, toJson, toTailwind, type Palette } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function safePalette(values: Options): Palette | null {
  try {
    return buildPalette(values);
  } catch {
    return null;
  }
}

export default function PaletteGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const palette = safePalette(values);
        if (!palette) return null;
        // Swatch colors are the tool's output, so they are inline styles.
        return (
          <ul aria-label={s.paletteLabel} className="flex w-full flex-col gap-4">
            {palette.colors.map((color) => (
              <li key={color.name} className="flex flex-col gap-2">
                <div
                  className="flex h-20 items-end justify-between gap-2 rounded-md px-3 py-2 font-mono text-sm"
                  style={{ background: color.hex, color: color.text }}
                >
                  <span>{color.name}</span>
                  <span>{color.hex}</span>
                </div>
                {color.scale.length ? (
                  <ol
                    aria-label={s.scaleOf(color.name)}
                    className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1"
                  >
                    {color.scale.map((step) => (
                      <li
                        key={step.step}
                        className="flex flex-col rounded-sm px-1.5 py-1 font-mono text-xs"
                        style={{ background: step.hex, color: step.text }}
                      >
                        <span className="font-semibold">
                          {step.step}
                          {step.exact ? <span className="sr-only">{s.yours}</span> : null}
                          {step.exact ? <span aria-hidden="true"> ●</span> : null}
                        </span>
                        <span>{step.hex}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            ))}
          </ul>
        );
      }}
      code={(values) => {
        const palette = safePalette(values);
        if (!palette) return [];
        return [
          { label: s.css, text: toCss(palette), filename: 'palette.css' },
          { label: s.tailwind, text: toTailwind(palette), filename: 'palette-theme.css' },
          { label: s.json, text: toJson(palette), filename: 'palette.json' },
        ];
      }}
      footer={(values) =>
        safePalette(values)?.grey ? <Notice tone="warn">{s.greyNote}</Notice> : null
      }
    />
  );
}
