'use client';

import { toStyleObject } from '@/engines/css-effects';
import { VisualShell } from '@/shells';
import { buildCss, tooltipParts, triangleProps } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const DIRECTIONS: Record<Options['direction'], string> = {
  up: s.up,
  down: s.down,
  left: s.left,
  right: s.right,
  'up-left': s.upLeft,
  'up-right': s.upRight,
  'down-left': s.downLeft,
  'down-right': s.downRight,
};
const SIDES: Record<Options['side'], string> = {
  top: s.top,
  right: s.right,
  bottom: s.bottom,
  left: s.left,
};

function Preview({ values }: { values: Options }) {
  if (values.make === 'tooltip') {
    const { bubble, arrow } = tooltipParts(values);
    const { content: _content, ...arrowStyle } = arrow;
    const text = values.tip.trim() || s.sampleTip;
    return (
      <div
        role="img"
        aria-label={s.altTooltip(text, SIDES[values.side].toLowerCase())}
        className="flex min-h-72 w-full items-center justify-center overflow-hidden rounded-md p-16"
        style={{ background: values.background }}
      >
        <div
          aria-hidden="true"
          className="max-w-full text-sm break-words"
          style={toStyleObject(bubble)}
        >
          {text}
          <span style={toStyleObject(arrowStyle)} />
        </div>
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={s.altTriangle(
        DIRECTIONS[values.direction].toLowerCase(),
        values.width,
        values.height,
      )}
      className="flex min-h-72 w-full items-center justify-center overflow-hidden rounded-md p-6"
      style={{ background: values.background }}
    >
      <div aria-hidden="true" className="shrink-0" style={toStyleObject(triangleProps(values))} />
    </div>
  );
}

export default function CssTriangleGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <Preview values={values} />}
      code={(values) => [
        {
          label: 'CSS',
          text: buildCss(values),
          filename: values.make === 'tooltip' ? 'tooltip.css' : 'triangle.css',
        },
      ]}
    />
  );
}
