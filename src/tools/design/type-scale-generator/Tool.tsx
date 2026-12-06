'use client';

import {
  cssCustomProperties,
  designTokens,
  formatLength,
  scssVariables,
} from '@/engines/css-length';
import { VisualShell } from '@/shells';
import { ErrorNotice } from '@/ui';
import { buildTypeScale, type TypeStep } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

/** Sizes above this are drawn at this size: the label still gives the real one. */
const PREVIEW_CAP = 160;

function attempt(values: Inputs): { steps: TypeStep[] } | { error: unknown } {
  try {
    return { steps: buildTypeScale(values) };
  } catch (error) {
    return { error };
  }
}

export default function TypeScaleGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const result = attempt(values);
        if ('error' in result) return <ErrorNotice error={result.error} />;
        return (
          <ol aria-label={s.previewLabel} className="flex w-full flex-col gap-4 overflow-hidden">
            {result.steps.map((step) => (
              <li key={step.step} className="flex flex-col gap-1">
                <span className="font-mono text-xs text-ink-soft">
                  {s.stepLabel(String(step.step), step.value, formatLength(step.px, 'px', 2))}
                </span>
                {/* The size is the tool's output, so it is an inline style. */}
                <span
                  className="block overflow-hidden leading-tight text-ellipsis whitespace-nowrap text-ink"
                  style={{ fontSize: `${Math.min(step.px, PREVIEW_CAP)}px` }}
                >
                  {values.sample || s.sampleDefault}
                </span>
              </li>
            ))}
          </ol>
        );
      }}
      code={(values) => {
        const result = attempt(values);
        if ('error' in result) return [];
        return [
          {
            label: s.cssVariables,
            text: cssCustomProperties(result.steps),
            filename: 'type-scale.css',
          },
          {
            label: s.scssVariables,
            text: scssVariables(result.steps),
            filename: 'type-scale.scss',
          },
          { label: s.jsonTokens, text: designTokens(result.steps), filename: 'type-scale.json' },
        ];
      }}
    />
  );
}
