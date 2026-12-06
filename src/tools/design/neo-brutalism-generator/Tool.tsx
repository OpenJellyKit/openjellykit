'use client';

import { toStyleObject } from '@/engines/css-effects';
import { VisualShell } from '@/shells';
import { buildCss, previewStates } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const COMPONENT_NAMES = { button: s.button, card: s.card, input: s.input, tag: s.tag };
const CAPTIONS: Record<string, string> = {
  normal: s.normal,
  hover: s.hovered,
  active: s.pressed,
  focus: s.focused,
};

function Sample({ values, style }: { values: Options; style: React.CSSProperties }) {
  const label = values.label.trim() || s.sampleLabel;
  if (values.component === 'card') {
    return (
      <div style={{ ...style, maxWidth: '16rem' }}>
        <p className="text-lg font-bold">{label}</p>
        <p className="mt-1 text-sm">{s.cardBody}</p>
      </div>
    );
  }
  if (values.component === 'input') {
    return <span style={{ ...style, display: 'inline-block', minWidth: '10rem' }}>{label}</span>;
  }
  return <span style={{ ...style, display: 'inline-block' }}>{label}</span>;
}

function Preview({ values }: { values: Options }) {
  const label = values.label.trim() || s.sampleLabel;
  return (
    // The component styles are the tool's output, so they are inline styles.
    <div
      role="img"
      aria-label={s.alt(COMPONENT_NAMES[values.component].toLowerCase(), label)}
      className="flex min-h-72 w-full flex-wrap items-center justify-center gap-x-10 gap-y-8 rounded-md p-8"
      style={{ background: values.page }}
    >
      {previewStates(values).map((entry) => (
        <div key={entry.state} className="flex flex-col items-center gap-4" aria-hidden="true">
          <Sample values={values} style={toStyleObject(entry.properties)} />
          <span className="rounded-sm bg-surface px-2 py-0.5 text-xs text-ink-soft">
            {CAPTIONS[entry.state] ?? entry.state}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function NeoBrutalismGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <Preview values={values} />}
      code={(values) => [{ label: 'CSS', text: buildCss(values), filename: 'neo-brutalism.css' }]}
    />
  );
}
