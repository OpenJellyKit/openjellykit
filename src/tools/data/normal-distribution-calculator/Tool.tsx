'use client';

import { CalculatorShell } from '@/shells';
import { calculate, curveDescription, curveGeometry } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

function BellCurve({ values }: { values: Inputs }) {
  const curve = curveGeometry(values);
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-sm font-medium text-ink-soft">{s.curveTitle}</figcaption>
      <svg
        viewBox={`0 0 ${curve.width} ${curve.height}`}
        className="h-auto w-full"
        role="img"
        aria-label={curveDescription(values)}
      >
        {curve.shaded.map((d, i) => (
          <path key={i} d={d} className="fill-accent-soft stroke-none" />
        ))}
        <path d={curve.line} className="fill-none stroke-accent" strokeWidth={2} />
        <line
          x1={0}
          x2={curve.width}
          y1={curve.baseline}
          y2={curve.baseline}
          className="stroke-line-strong"
          strokeWidth={1}
        />
        {curve.marks.map((x, i) => (
          <line
            key={i}
            x1={x}
            x2={x}
            y1={8}
            y2={curve.baseline}
            className="stroke-ink"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        ))}
        {curve.ticks.map((tick) => (
          <g key={tick.at}>
            <line
              x1={tick.at}
              x2={tick.at}
              y1={curve.baseline}
              y2={curve.baseline + 5}
              className="stroke-line-strong"
            />
            <text
              x={tick.at}
              y={curve.baseline + 20}
              textAnchor="middle"
              className="fill-ink-soft"
              fontSize={13}
            >
              {tick.label}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

export default function NormalDistributionCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
      resultExtra={(values) => <BellCurve values={values} />}
    />
  );
}
