'use client';

import { ArrowUpDown } from 'lucide-react';
import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { contrastReadout, previewColors } from './logic';
import { fields } from './options';
import { s } from './strings';

function Picker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (hex: string) => void;
}) {
  return (
    <input
      type="color"
      aria-label={label}
      value={value ?? '#000000'}
      onChange={(event) => onChange(event.target.value)}
      className="size-11 shrink-0 cursor-pointer rounded-md border border-field bg-surface p-0.5"
    />
  );
}

export default function ContrastChecker() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.colors}
      resultTitle={s.result}
      compute={contrastReadout}
      formExtra={({ values, patch, set }) => {
        const colors = previewColors(values);
        return (
          <div className="flex flex-wrap items-center gap-3">
            <Picker label={s.pickText} value={colors?.text} onChange={(hex) => set('text', hex)} />
            <Picker
              label={s.pickBackground}
              value={colors?.background}
              onChange={(hex) => set('background', hex)}
            />
            <Button
              icon={<ArrowUpDown aria-hidden="true" />}
              onClick={() => patch({ text: values.background, background: values.text })}
            >
              {s.swap}
            </Button>
          </div>
        );
      }}
      resultExtra={(values) => {
        const colors = previewColors(values);
        if (!colors) return null;
        // The two colors are the data being checked, so they are inline styles.
        return (
          <figure
            aria-label={s.previewOf(colors.text, colors.background)}
            className="mt-4 overflow-hidden rounded-md border border-line"
          >
            <figcaption className="label-caps border-b border-line bg-sunken px-3 py-1.5 text-ink-soft">
              {s.preview}
            </figcaption>
            <div
              className="flex flex-col gap-2 p-4"
              style={{ color: colors.text, background: colors.background }}
            >
              <p className="text-2xl">{s.sampleLarge}</p>
              <p className="text-base">{s.sampleNormal}</p>
            </div>
          </figure>
        );
      }}
    />
  );
}
