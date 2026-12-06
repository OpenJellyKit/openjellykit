'use client';

import { formatNumber } from '@/lib/format';
import { CalculatorShell } from '@/shells';
import { drawable, layout, triangleReadout, type Triangle } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function Drawing({
  triangle,
  decimals,
  title,
}: {
  triangle: Triangle;
  decimals: number;
  title?: string;
}) {
  const { points, width, height } = layout(triangle);
  const { A, B, C } = points;
  const n = (value: number) => formatNumber(value, decimals);
  const centre: [number, number] = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3];
  // Vertex labels sit just outside the corner, side labels just outside the edge's midpoint.
  const away = (p: [number, number], distance: number): [number, number] => {
    const dx = p[0] - centre[0];
    const dy = p[1] - centre[1];
    const length = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / length) * distance, p[1] + (dy / length) * distance];
  };
  const mid = (p: [number, number], q: [number, number]): [number, number] => [
    (p[0] + q[0]) / 2,
    (p[1] + q[1]) / 2,
  ];
  const labels: { text: string; at: [number, number]; strong?: boolean }[] = [
    { text: s.vertexA, at: away(A, 12), strong: true },
    { text: s.vertexB, at: away(B, 12), strong: true },
    { text: s.vertexC, at: away(C, 12), strong: true },
    { text: s.edgeA, at: away(mid(B, C), 10) },
    { text: s.edgeB, at: away(mid(A, C), 10) },
    { text: s.edgeC, at: away(mid(A, B), 10) },
  ];
  return (
    <figure className="mt-2">
      {title ? <figcaption className="mb-1 text-sm text-ink-soft">{title}</figcaption> : null}
      <svg
        role="img"
        aria-label={s.drawingLabel(
          n(triangle.a),
          n(triangle.b),
          n(triangle.c),
          n(triangle.A),
          n(triangle.B),
          n(triangle.C),
        )}
        viewBox={`-16 -16 ${width + 32} ${height + 32}`}
        className="h-auto w-full max-w-sm text-ink"
      >
        <polygon
          points={[A, B, C].map((p) => p.join(',')).join(' ')}
          className="fill-accent-soft stroke-accent"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {labels.map((label) => (
          <text
            key={label.text}
            x={label.at[0]}
            y={label.at[1]}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={13}
            fontWeight={label.strong ? 700 : 400}
            fontStyle={label.strong ? 'normal' : 'italic'}
            className="fill-current"
          >
            {label.text}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function Drawings({ values }: { values: Options }) {
  const { triangles, decimals } = drawable(values);
  const two = triangles.length > 1;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {triangles.map((triangle, index) => (
        <Drawing
          key={index}
          triangle={triangle}
          decimals={decimals}
          {...(two ? { title: s.triangleN(index + 1) } : {})}
        />
      ))}
    </div>
  );
}

export default function TriangleCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={triangleReadout}
      resultExtra={(values) => <Drawings values={values} />}
    />
  );
}
