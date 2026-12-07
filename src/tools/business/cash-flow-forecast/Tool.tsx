'use client';

import { Plus, Sparkles, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Badge,
  Button,
  CopyButton,
  DownloadButton,
  Notice,
  NumberInput,
  Pane,
  Segmented,
  Select,
  TextInput,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  computeForecast,
  exportForecast,
  formatMoney,
  getScenarioPreset,
  type CashFlowLine,
  type ForecastSummary,
  type LineFrequency,
  type LineKind,
  type ScenarioPresetId,
} from './logic';
import {
  CURRENCY_LABELS,
  EXPORT_LABELS,
  fields,
  HORIZON_LABELS,
  type CurrencyCode,
  type ExportFormat,
  type HorizonChoice,
} from './options';
import { s } from './strings';

const HORIZON_OPTIONS = (Object.keys(HORIZON_LABELS) as HorizonChoice[]).map((value) => ({
  value,
  label: HORIZON_LABELS[value],
}));

const CURRENCY_OPTIONS = (Object.keys(CURRENCY_LABELS) as CurrencyCode[]).map((value) => ({
  value,
  label: CURRENCY_LABELS[value],
}));

const EXPORT_OPTIONS = (Object.keys(EXPORT_LABELS) as ExportFormat[]).map((value) => ({
  value,
  label: EXPORT_LABELS[value],
}));

const FREQUENCY_OPTIONS: { value: LineFrequency; label: string }[] = [
  { value: 'monthly', label: s.freqMonthly },
  { value: 'quarterly', label: s.freqQuarterly },
  { value: 'once', label: s.freqOnce },
];

function StatCard({
  label,
  value,
  detail,
  tone = 'default',
}: {
  label: string;
  value: string;
  detail: string;
  tone?: 'default' | 'ok' | 'danger';
}) {
  const valueClass =
    tone === 'ok' ? 'text-accent-ink' : tone === 'danger' ? 'text-danger-ink' : 'text-ink';
  return (
    <div className="border-border-soft min-w-0 rounded-xl border bg-surface p-3.5">
      <div className="text-[11px] font-semibold tracking-wider text-ink-faint uppercase">
        {label}
      </div>
      <div
        className={`mt-1 truncate text-base font-semibold tracking-tight tabular-nums sm:text-lg ${valueClass}`}
      >
        {value}
      </div>
      <div className="mt-0.5 truncate text-xs text-ink-soft">{detail}</div>
    </div>
  );
}

function ForecastChart({
  summary,
  currency,
}: {
  summary: ForecastSummary;
  currency: CurrencyCode;
}) {
  const width = 680;
  const height = 240;
  const padLeft = 62;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = [
    0,
    summary.startingCash,
    ...summary.months.flatMap((m) => [m.endingBalance, m.net]),
  ];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(1000, rawMax - rawMin);
  const minVal = rawMin < 0 ? rawMin - span * 0.08 : 0;
  const maxVal = rawMax + span * 0.1;
  const range = Math.max(1, maxVal - minVal);

  const yOf = (val: number) => padTop + ((maxVal - val) / range) * plotH;
  const zeroY = yOf(0);
  const count = summary.months.length;
  const slotW = plotW / Math.max(1, count);
  const barW = Math.max(6, Math.min(26, slotW * 0.48));

  const ticks = [maxVal, maxVal - range / 3, maxVal - (2 * range) / 3, minVal];

  const linePoints = summary.months
    .map((m, idx) => {
      const cx = padLeft + slotW * (idx + 0.5);
      return `${cx.toFixed(1)},${yOf(m.endingBalance).toFixed(1)}`;
    })
    .join(' ');

  const showEvery = count > 14 ? 2 : 1;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />
          {s.chartBalanceLegend}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: 'rgba(16, 185, 129, 0.65)' }}
            aria-hidden
          />
          {s.chartNetPosLegend}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: 'rgba(244, 63, 94, 0.65)' }}
            aria-hidden
          />
          {s.chartNetNegLegend}
        </span>
      </div>

      <div className="border-border-soft bg-surface-subtle overflow-hidden rounded-lg border p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={s.chartAriaLabel}
          className="h-auto w-full select-none"
        >
          {/* Horizontal grid lines */}
          {ticks.map((tick, idx) => {
            const y = yOf(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.1}
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={10}
                  fill="currentColor"
                  opacity={0.6}
                >
                  {formatMoney(tick, currency, { compact: true })}
                </text>
              </g>
            );
          })}

          {/* Zero reference line */}
          <line
            x1={padLeft}
            y1={zeroY}
            x2={width - padRight}
            y2={zeroY}
            stroke="currentColor"
            strokeOpacity={0.32}
            strokeWidth={1.25}
          />

          {/* Monthly net cash flow bars */}
          {summary.months.map((m, idx) => {
            const cx = padLeft + slotW * (idx + 0.5);
            const yVal = yOf(m.net);
            const barTop = Math.min(zeroY, yVal);
            const barH = Math.max(1.5, Math.abs(zeroY - yVal));
            return (
              <rect
                key={`bar-${m.month}`}
                x={cx - barW / 2}
                y={barTop}
                width={barW}
                height={barH}
                rx={2.5}
                fill={m.net >= 0 ? '#10b981' : '#f43f5e'}
                fillOpacity={0.45}
              />
            );
          })}

          {/* Ending cash balance polyline */}
          {summary.months.length > 1 ? (
            <polyline
              fill="none"
              stroke="var(--accent, #0f766e)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={linePoints}
            />
          ) : null}

          {/* Balance dots & month x-axis labels */}
          {summary.months.map((m, idx) => {
            const cx = padLeft + slotW * (idx + 0.5);
            const cy = yOf(m.endingBalance);
            const isNegative = m.endingBalance < 0;
            return (
              <g key={`pt-${m.month}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={3.5}
                  fill={isNegative ? '#e11d48' : 'var(--accent, #0f766e)'}
                  stroke="var(--surface, #ffffff)"
                  strokeWidth={1.5}
                />
                {idx % showEvery === 0 || idx === count - 1 ? (
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize={10}
                    fill="currentColor"
                    opacity={0.65}
                  >
                    {m.shortLabel}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function LineEditorCard({
  line,
  horizon,
  onUpdate,
  onRemove,
}: {
  line: CashFlowLine;
  horizon: number;
  onUpdate: (patch: Partial<CashFlowLine>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="border-border-soft bg-surface-subtle space-y-2.5 rounded-lg border p-3">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextInput label={s.colName} value={line.name} onChange={(name) => onUpdate({ name })} />
        </div>
        <Button size="sm" variant="ghost" aria-label={s.removeLine(line.name)} onClick={onRemove}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumberInput
          label={s.colAmount}
          value={line.amount}
          min={0}
          step={500}
          onChange={(amount) =>
            onUpdate({ amount: Number.isFinite(amount) ? Math.max(0, amount) : 0 })
          }
        />
        <Select
          label={s.colFrequency}
          options={FREQUENCY_OPTIONS}
          value={line.frequency}
          onChange={(frequency) => onUpdate({ frequency: frequency as LineFrequency })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumberInput
          label={s.colStartMonth}
          value={line.startMonth}
          min={1}
          max={horizon}
          step={1}
          onChange={(startMonth) =>
            onUpdate({
              startMonth: Number.isFinite(startMonth)
                ? Math.max(1, Math.min(horizon, Math.floor(startMonth)))
                : 1,
            })
          }
        />
        {line.frequency !== 'once' ? (
          <NumberInput
            label={s.colGrowth}
            value={line.growthRatePct}
            min={-50}
            max={100}
            step={0.5}
            onChange={(growthRatePct) =>
              onUpdate({ growthRatePct: Number.isFinite(growthRatePct) ? growthRatePct : 0 })
            }
          />
        ) : (
          <div />
        )}
      </div>
    </div>
  );
}

const DEFAULT_PRESET = getScenarioPreset('saas');

export default function CashFlowForecastTool() {
  const { values, set } = useFieldValues(fields);
  const [presetId, setPresetId] = useState<ScenarioPresetId | null>('saas');
  const [startingCash, setStartingCash] = useState<number>(DEFAULT_PRESET.startingCash);
  const [lines, setLines] = useState<CashFlowLine[]>(DEFAULT_PRESET.lines);
  const nextIdRef = useRef(100);

  const horizonNum = Number(values.horizon) || 12;

  const loadPreset = (id: ScenarioPresetId) => {
    const preset = getScenarioPreset(id);
    setPresetId(id);
    setStartingCash(preset.startingCash);
    setLines(preset.lines);
    set('horizon', preset.horizon);
  };

  const addLine = (kind: LineKind) => {
    const id = `custom-${nextIdRef.current++}`;
    setPresetId(null);
    setLines((prev) => [
      ...prev,
      {
        id,
        name: kind === 'inflow' ? s.newInflowName : s.newOutflowName,
        kind,
        amount: kind === 'inflow' ? 5000 : 2500,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 0,
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<CashFlowLine>) => {
    setPresetId(null);
    setLines((prev) => prev.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  };

  const removeLine = (id: string) => {
    setPresetId(null);
    setLines((prev) => prev.filter((line) => line.id !== id));
  };

  const summary = useMemo(
    () => computeForecast(startingCash, horizonNum, lines),
    [startingCash, horizonNum, lines],
  );

  const exportedText = useMemo(
    () => exportForecast(summary, values.currency, values.exportFormat),
    [summary, values.currency, values.exportFormat],
  );

  const inflows = useMemo(() => lines.filter((l) => l.kind === 'inflow'), [lines]);
  const outflows = useMemo(() => lines.filter((l) => l.kind === 'outflow'), [lines]);

  const runwayDisplay = useMemo(() => {
    if (summary.zeroCrossingMonth !== null) {
      return {
        value: s.statRunwayDepleted(summary.zeroCrossingMonth),
        detail: s.statRunwayDepletedDetail(s.monthPrefix(summary.zeroCrossingMonth)),
        tone: 'danger' as const,
      };
    }
    if (summary.estimatedRunwayMonths !== null) {
      return {
        value: s.statRunwayEstMonths(summary.estimatedRunwayMonths.toFixed(1)),
        detail: s.statRunwayEstDetail,
        tone: 'default' as const,
      };
    }
    return {
      value: s.statRunwayPositive,
      detail: s.statRunwaySustainable,
      tone: 'ok' as const,
    };
  }, [summary]);

  const exportExt = values.exportFormat === 'json' ? 'json' : 'csv';
  const exportMime =
    values.exportFormat === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';

  return (
    <ToolLayout>
      <div className="space-y-4">
        {/* Top controls: scenarios + horizon + currency */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-ink-soft">{s.presetsLabel}</span>
            {(
              [
                ['saas', s.presetSaas],
                ['agency', s.presetAgency],
                ['retail', s.presetRetail],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={presetId === id ? 'secondary' : 'ghost'}
                onClick={() => loadPreset(id)}
              >
                {presetId === id ? <Sparkles className="h-3 w-3 text-accent" aria-hidden /> : null}
                {label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <Segmented
              label={s.horizonLabel}
              options={HORIZON_OPTIONS}
              value={values.horizon}
              onChange={(h) => set('horizon', h as HorizonChoice)}
            />
            <div className="w-32">
              <Select
                label={s.currencyLabel}
                options={CURRENCY_OPTIONS}
                value={values.currency}
                onChange={(c) => set('currency', c as CurrencyCode)}
              />
            </div>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={s.statEndingCash}
            value={formatMoney(summary.endingCash, values.currency)}
            detail={s.statEndingDelta(
              formatMoney(summary.netChange, values.currency, { signed: true, compact: true }),
              horizonNum,
            )}
            tone={summary.endingCash < 0 ? 'danger' : 'default'}
          />
          <StatCard
            label={s.statRunway}
            value={runwayDisplay.value}
            detail={runwayDisplay.detail}
            tone={runwayDisplay.tone}
          />
          <StatCard
            label={s.statAvgNet}
            value={formatMoney(summary.averageMonthlyNet, values.currency, { signed: true })}
            detail={summary.averageMonthlyNet >= 0 ? s.statAvgNetSurplus : s.statAvgNetBurn}
            tone={summary.averageMonthlyNet >= 0 ? 'ok' : 'default'}
          />
          <StatCard
            label={s.statLowestCash}
            value={formatMoney(summary.lowestBalance, values.currency)}
            detail={s.statLowestDetail(s.monthPrefix(summary.lowestBalanceMonth))}
            tone={summary.lowestBalance < 0 ? 'danger' : 'default'}
          />
        </div>

        {summary.zeroCrossingMonth !== null ? (
          <Notice tone="warn">
            {s.crunchWarning(
              s.monthPrefix(summary.zeroCrossingMonth),
              formatMoney(
                summary.months[summary.zeroCrossingMonth - 1]?.endingBalance ?? 0,
                values.currency,
              ),
            )}
          </Notice>
        ) : null}

        {/* Main 2-column workspace */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left column: Starting cash + inflows + outflows */}
          <div className="min-w-0 lg:col-span-5">
            <Pane title={s.settingsPane}>
              <div className="space-y-4">
                <NumberInput
                  label={s.startingCashLabel}
                  value={startingCash}
                  min={0}
                  step={5000}
                  onChange={(v) => {
                    setPresetId(null);
                    setStartingCash(Number.isFinite(v) ? Math.max(0, v) : 0);
                  }}
                />

                {/* Inflows */}
                <div className="border-border-soft space-y-2.5 border-t pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-ink-soft uppercase">
                      <TrendingUp
                        className="text-emerald-600 dark:text-emerald-400 h-3.5 w-3.5"
                        aria-hidden
                      />
                      <span>{s.inflowsHeading}</span>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => addLine('inflow')}>
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      {s.addInflow}
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {inflows.map((line) => (
                      <LineEditorCard
                        key={line.id}
                        line={line}
                        horizon={horizonNum}
                        onUpdate={(patch) => updateLine(line.id, patch)}
                        onRemove={() => removeLine(line.id)}
                      />
                    ))}
                  </div>
                </div>

                {/* Outflows */}
                <div className="border-border-soft space-y-2.5 border-t pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-ink-soft uppercase">
                      <TrendingDown
                        className="text-rose-600 dark:text-rose-400 h-3.5 w-3.5"
                        aria-hidden
                      />
                      <span>{s.outflowsHeading}</span>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => addLine('outflow')}>
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      {s.addOutflow}
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {outflows.map((line) => (
                      <LineEditorCard
                        key={line.id}
                        line={line}
                        horizon={horizonNum}
                        onUpdate={(patch) => updateLine(line.id, patch)}
                        onRemove={() => removeLine(line.id)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </Pane>
          </div>

          {/* Right column: Chart + Monthly ledger */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <Pane title={s.chartPane}>
              <ForecastChart summary={summary} currency={values.currency} />
            </Pane>

            <Pane
              title={s.schedulePane}
              actions={
                <div className="flex items-center gap-1.5">
                  <CopyButton text={exportedText} label={s.copy} what={s.copyWhat} />
                  <DownloadButton
                    filename={`${s.exportFilenameBase}.${exportExt}`}
                    content={exportedText}
                    type={exportMime}
                    label={s.download}
                    what={s.downloadWhat(exportExt)}
                    variant="primary"
                  />
                </div>
              }
            >
              <div className="space-y-3">
                <Segmented
                  label={s.exportFormatLabel}
                  options={EXPORT_OPTIONS}
                  value={values.exportFormat}
                  onChange={(fmt) => set('exportFormat', fmt as ExportFormat)}
                />

                <div
                  tabIndex={0}
                  role="region"
                  aria-label={s.schedulePane}
                  className="border-border-soft overflow-x-auto rounded-lg border"
                >
                  <table className="w-full min-w-[440px] border-collapse text-xs">
                    <thead>
                      <tr className="border-border-soft bg-surface-subtle border-b text-left text-[11px] font-semibold tracking-wider text-ink-faint uppercase">
                        <th className="px-3 py-2">{s.tableMonth}</th>
                        <th className="px-3 py-2 text-right">{s.tableInflow}</th>
                        <th className="px-3 py-2 text-right">{s.tableOutflow}</th>
                        <th className="px-3 py-2 text-right">{s.tableNet}</th>
                        <th className="px-3 py-2 text-right">{s.tableBalance}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-border-soft divide-y font-mono tabular-nums">
                      {summary.months.map((m) => (
                        <tr key={m.month} className="hover:bg-surface-subtle/60">
                          <td className="px-3 py-2 font-sans font-medium text-ink">
                            <span className="inline-flex items-center gap-1.5">
                              {m.label}
                              {m.month === summary.lowestBalanceMonth ? (
                                <Badge tone={m.endingBalance < 0 ? 'danger' : 'warn'}>
                                  {s.statLowestCash}
                                </Badge>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right text-ink-soft">
                            {formatMoney(m.inflow, values.currency)}
                          </td>
                          <td className="px-3 py-2 text-right text-ink-soft">
                            {formatMoney(m.outflow, values.currency)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-medium ${
                              m.net >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {formatMoney(m.net, values.currency, { signed: true })}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-semibold ${
                              m.endingBalance < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-ink'
                            }`}
                          >
                            {formatMoney(m.endingBalance, values.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-border-soft bg-surface-subtle border-t font-mono font-semibold tabular-nums">
                        <td className="px-3 py-2 font-sans text-ink">{s.tableTotal}</td>
                        <td className="px-3 py-2 text-right text-ink">
                          {formatMoney(summary.totalInflow, values.currency)}
                        </td>
                        <td className="px-3 py-2 text-right text-ink">
                          {formatMoney(summary.totalOutflow, values.currency)}
                        </td>
                        <td className="px-3 py-2 text-right text-ink">
                          {formatMoney(summary.netChange, values.currency, { signed: true })}
                        </td>
                        <td className="px-3 py-2 text-right text-ink">
                          {formatMoney(summary.endingCash, values.currency)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </Pane>
          </div>
        </div>

        <Notice tone="info">{s.privacyNotice}</Notice>
      </div>
    </ToolLayout>
  );
}
