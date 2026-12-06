'use client';

import {
  cssCustomProperties,
  designTokens,
  formatLength,
  scssVariables,
} from '@/engines/css-length';
import { VisualShell } from '@/shells';
import { ErrorNotice } from '@/ui';
import { buildSpacingScale, type SpacingStep } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

function attempt(values: Inputs): { steps: SpacingStep[] } | { error: unknown } {
  try {
    return { steps: buildSpacingScale(values) };
  } catch (error) {
    return { error };
  }
}

export default function SpacingScaleGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => {
        const result = attempt(values);
        if ('error' in result) return <ErrorNotice error={result.error} />;
        return (
          <ol aria-label={s.previewLabel} className="flex w-full flex-col gap-3">
            {result.steps.map((step) => {
              const px = formatLength(step.px, 'px', 2);
              return (
                <li key={step.name} className="flex flex-col gap-1">
                  <span className="font-mono text-xs text-ink-soft">
                    {s.stepLabel(step.name, step.value, px)}
                  </span>
                  {/* The width is the tool's output, so it is an inline style. */}
                  <div
                    role="img"
                    aria-label={s.barLabel(step.name, px)}
                    className="h-4 max-w-full rounded-sm bg-accent"
                    style={{ width: `${step.px}px`, minWidth: step.px > 0 ? '1px' : 0 }}
                  />
                </li>
              );
            })}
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
            filename: 'spacing.css',
          },
          { label: s.scssVariables, text: scssVariables(result.steps), filename: 'spacing.scss' },
          { label: s.jsonTokens, text: designTokens(result.steps), filename: 'spacing.json' },
        ];
      }}
    />
  );
}
