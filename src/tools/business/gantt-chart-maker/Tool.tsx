'use client';

import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import { drawChart } from './draw';
import {
  altText,
  chartToSvg,
  describePlan,
  layoutChart,
  planFrom,
  scheduleToCsv,
  type Chart,
  type Schedule,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Built = { plan: Schedule; chart: Chart };

// The shell asks for the size, the drawing, the exports and the footer separately; work the
// plan out once for each set of values.
let cache: { values: Options; built: Built } | null = null;

function build(values: Options): Built {
  if (cache && cache.values === values) return cache.built;
  const plan = planFrom(values);
  const built = { plan, chart: layoutChart(plan, values) };
  cache = { values, built };
  return built;
}

function attempt(values: Options): Built | null {
  try {
    return build(values);
  } catch {
    return null;
  }
}

export default function GanttChartMaker() {
  return (
    <VisualShell
      fields={fields}
      persist="none"
      canvas={{
        size: (values) => {
          const built = attempt(values);
          return built
            ? { width: built.chart.width, height: built.chart.height }
            : { width: 600, height: 200 };
        },
        draw: (context, values) => drawChart(context, build(values).chart),
        filename: 'gantt-chart',
        formats: ['png', 'jpeg'],
        alt: (values) => {
          const built = attempt(values);
          return built ? altText(built.plan) : s.altEmpty;
        },
      }}
      exports={(values) => [
        {
          label: s.downloadSvg,
          filename: 'gantt-chart.svg',
          mime: 'image/svg+xml',
          build: () => {
            const built = build(values);
            return chartToSvg(built.chart, altText(built.plan));
          },
        },
        {
          label: s.downloadCsv,
          filename: 'gantt-chart.csv',
          mime: 'text/csv',
          build: () => scheduleToCsv(build(values).plan, values.workdays),
        },
      ]}
      footer={(values) => {
        const built = attempt(values);
        if (!built) return null;
        return (
          <div className="space-y-2">
            <p className="text-sm text-ink-soft">{describePlan(built.plan)}</p>
            {built.plan.warnings.map((warning) => (
              <Notice key={warning} tone="warn">
                {warning}
              </Notice>
            ))}
          </div>
        );
      }}
    />
  );
}
