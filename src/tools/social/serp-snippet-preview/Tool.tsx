'use client';

import { ToolError } from '@/lib/errors';
import { CalculatorShell } from '@/shells';
import { calculate, FONT_FAMILY, snippet, type Measure } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

let context: CanvasRenderingContext2D | null | undefined;

/** Canvas measureText, with one canvas kept for every measurement. */
const measure: Measure = (text, font) => {
  if (context === undefined) context = document.createElement('canvas').getContext('2d');
  if (!context) throw new ToolError(s.noMeasure);
  context.font = font;
  return context.measureText(text).width;
};

const compute = (values: Inputs) => calculate(values, measure);

function Preview({ values }: { values: Inputs }) {
  const result = snippet(values, measure);
  return (
    <figure
      aria-label={s.previewLabel(result.title.shown)}
      className="overflow-hidden rounded-lg border border-line bg-surface p-4"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <p className="truncate text-sm text-ink-soft">{result.crumb}</p>
      <p
        className="mt-1 break-words text-accent-text"
        style={{ fontSize: 20, lineHeight: 1.3, maxWidth: values.titleWidth }}
      >
        {result.title.shown}
      </p>
      {result.description ? (
        <p
          className="mt-1 break-words text-ink-soft"
          style={{ fontSize: 14, lineHeight: 1.58, maxWidth: values.titleWidth }}
        >
          {result.description.shown}
        </p>
      ) : null}
    </figure>
  );
}

export default function SerpSnippetPreview() {
  return (
    <CalculatorShell
      fields={fields}
      compute={compute}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      resultExtra={(values) => <Preview values={values} />}
    />
  );
}
