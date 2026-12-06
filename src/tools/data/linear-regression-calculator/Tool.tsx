'use client';

import { CalculatorShell } from '@/shells';
import { Readout } from '@/ui';
import { analyseRegression, PLOT, regressionReadout, type PlotModel } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function LinearRegressionCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      persist="none"
      compute={regressionReadout}
      resultExtra={(values) => {
        const { plot, residuals } = analyseRegression(values);
        return (
          <div className="space-y-5">
            {plot ? <ScatterPlot plot={plot} /> : null}
            {residuals ? <Readout data={residuals} /> : null}
          </div>
        );
      }}
    />
  );
}

function ScatterPlot({ plot }: { plot: PlotModel }) {
  const right = PLOT.width - PLOT.right;
  const bottom = PLOT.height - PLOT.bottom;
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium text-ink">{s.plotTitle}</figcaption>
      <svg
        role="img"
        aria-label={plot.alt}
        viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
        className="h-auto w-full rounded-md border border-line bg-surface text-ink-soft"
      >
        <defs>
          <clipPath id="regression-frame">
            <rect x={PLOT.left} y={PLOT.top} width={right - PLOT.left} height={bottom - PLOT.top} />
          </clipPath>
        </defs>
        {plot.yTicks.map((tick) => (
          <g key={`y${tick.at}`}>
            <line
              x1={PLOT.left}
              x2={right}
              y1={tick.at}
              y2={tick.at}
              className="stroke-line"
              strokeWidth={1}
            />
            <text
              x={PLOT.left - 6}
              y={tick.at}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-ink-soft text-[11px]"
            >
              {tick.label}
            </text>
          </g>
        ))}
        {plot.xTicks.map((tick) => (
          <g key={`x${tick.at}`}>
            <line
              x1={tick.at}
              x2={tick.at}
              y1={PLOT.top}
              y2={bottom}
              className="stroke-line"
              strokeWidth={1}
            />
            <text
              x={tick.at}
              y={bottom + 16}
              textAnchor="middle"
              className="fill-ink-soft text-[11px]"
            >
              {tick.label}
            </text>
          </g>
        ))}
        <rect
          x={PLOT.left}
          y={PLOT.top}
          width={right - PLOT.left}
          height={bottom - PLOT.top}
          className="fill-none stroke-line-strong"
          strokeWidth={1}
        />
        <text
          x={(PLOT.left + right) / 2}
          y={PLOT.height - 8}
          textAnchor="middle"
          className="fill-ink text-xs"
        >
          {plot.xLabel}
        </text>
        <text
          transform={`translate(14 ${(PLOT.top + bottom) / 2}) rotate(-90)`}
          textAnchor="middle"
          className="fill-ink text-xs"
        >
          {plot.yLabel}
        </text>
        <g clipPath="url(#regression-frame)">
          {plot.points.map((point, index) => (
            <circle
              key={index}
              cx={point.cx}
              cy={point.cy}
              r={3.5}
              className="fill-accent-soft stroke-accent"
              strokeWidth={1.5}
            />
          ))}
          <path
            d={plot.curve}
            className="fill-none stroke-ink"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </g>
      </svg>
      <div className="flex flex-wrap gap-4 text-xs text-ink-soft" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" className="size-3">
            <circle
              cx={6}
              cy={6}
              r={4}
              className="fill-accent-soft stroke-accent"
              strokeWidth={1.5}
            />
          </svg>
          {s.legendPoints}
        </span>
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 20 12" className="h-3 w-5">
            <line x1={1} x2={19} y1={6} y2={6} className="stroke-ink" strokeWidth={2} />
          </svg>
          {s.legendCurve}
        </span>
      </div>
      {plot.thinned ? (
        <p className="text-xs text-ink-soft">{s.plotTooMany(plot.points.length, plot.thinned)}</p>
      ) : null}
    </figure>
  );
}
