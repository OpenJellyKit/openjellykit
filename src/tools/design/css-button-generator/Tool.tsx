'use client';

import { toStyleObject } from '@/engines/css-effects';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { formatNumber } from '@/lib/format';
import { buildCss, buttonStates, restingContrast } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const STYLE_NAMES = { solid: s.solid, outline: s.outline, soft: s.soft, brutal: s.brutal };

function Preview({ values }: { values: Options }) {
  const states = buttonStates(values);
  const label = values.label.trim() || s.sampleLabel;
  const samples = [
    { caption: s.normal, style: states.base },
    { caption: s.hover, style: { ...states.base, ...states.hover } },
    { caption: s.pressed, style: { ...states.base, ...states.active } },
  ];
  return (
    // The button styles are the tool's output, so they are inline styles.
    <div
      role="img"
      aria-label={s.alt(label, STYLE_NAMES[values.style].toLowerCase())}
      className="flex min-h-64 w-full flex-wrap items-center justify-center gap-x-8 gap-y-6 rounded-md p-6"
      style={{ background: values.page }}
    >
      {samples.map((sample) => (
        <div key={sample.caption} className="flex flex-col items-center gap-3" aria-hidden="true">
          <span style={toStyleObject(sample.style)}>{label}</span>
          <span className="rounded-sm bg-surface px-2 py-0.5 text-xs text-ink-soft">
            {sample.caption}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function CssButtonGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <Preview values={values} />}
      code={(values) => [{ label: 'CSS', text: buildCss(values), filename: 'button.css' }]}
      footer={(values) => {
        const ratio = restingContrast(values);
        const text = formatNumber(ratio, 2);
        return ratio >= 4.5 ? (
          <Notice tone="ok">{s.contrastGood(text)}</Notice>
        ) : (
          <Notice tone="warn">{s.contrastLow(text)}</Notice>
        );
      }}
    />
  );
}
