'use client';

import { FileUp, Sparkles, Trash2 } from 'lucide-react';
import { Fragment, useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { readText } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  Notice,
  NumberInput,
  Pane,
  Select,
  TextArea,
  Toggle,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
} from '@/ui';
import {
  analyzePromptText,
  buildSummaryReport,
  computePromptEstimates,
  formatInteger,
  formatUsd,
  formatVisibleToken,
  MAX_FILE_BYTES,
  tokenKindLabel,
  type TokenSpan,
} from './logic';
import {
  CONTEXT_WINDOW_LABELS,
  fields,
  PRICING_PRESET_LABELS,
  PRICING_RATES,
  TOKENIZER_LABELS,
  type ContextWindowChoice,
  type PricingPreset,
  type TokenizerProfile,
} from './options';
import { s } from './strings';

const TOKEN_HUES = [187, 250, 145, 70, 315, 25] as const;

const TOKENIZER_OPTIONS = (Object.keys(TOKENIZER_LABELS) as TokenizerProfile[]).map((value) => ({
  value,
  label: TOKENIZER_LABELS[value],
}));

const CONTEXT_OPTIONS = (Object.keys(CONTEXT_WINDOW_LABELS) as ContextWindowChoice[]).map(
  (value) => ({
    value,
    label: CONTEXT_WINDOW_LABELS[value],
  }),
);

const PRICING_OPTIONS = (Object.keys(PRICING_PRESET_LABELS) as PricingPreset[]).map((value) => ({
  value,
  label: PRICING_PRESET_LABELS[value],
}));

const PROFILE_HINTS: Record<TokenizerProfile, string> = {
  'modern-bpe': s.tokenizerModernHint,
  'classic-bpe': s.tokenizerClassicHint,
  sentencepiece: s.tokenizerSentencePieceHint,
  'code-bpe': s.tokenizerCodeHint,
};

function tokenChipStyle(index: number, selected: boolean) {
  const hue = TOKEN_HUES[(index - 1) % TOKEN_HUES.length]!;
  return {
    backgroundColor: `oklch(var(--cat-bg-l) var(--cat-bg-c) ${hue})`,
    color: `oklch(var(--cat-fg-l) var(--cat-fg-c) ${hue})`,
    boxShadow: selected ? 'inset 0 0 0 1.5px currentColor' : undefined,
  };
}

export default function AiTokenCounter() {
  const { values, set } = useFieldValues(fields, { persist: 'none' });
  const [text, setText] = useState<string>(s.sampleProseText);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pinnedTokenIndex, setPinnedTokenIndex] = useState<number | null>(null);
  const [hoveredTokenIndex, setHoveredTokenIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const debouncedText = useDebouncedValue(text, 75);

  const textAnalysis = useMemo(
    () => analyzePromptText(debouncedText, values.tokenizer),
    [debouncedText, values.tokenizer],
  );

  const analysis = useMemo(
    () =>
      computePromptEstimates(textAnalysis, {
        contextWindow: values.contextWindow,
        customContext: values.customContext,
        expectedOutputTokens: values.expectedOutputTokens,
        inputRate: values.inputRate,
        outputRate: values.outputRate,
        requests: values.requests,
      }),
    [
      textAnalysis,
      values.contextWindow,
      values.customContext,
      values.expectedOutputTokens,
      values.inputRate,
      values.outputRate,
      values.requests,
    ],
  );

  const activeTokenIndex = hoveredTokenIndex ?? pinnedTokenIndex;
  const selectedToken: TokenSpan | null = useMemo(() => {
    if (activeTokenIndex === null) return null;
    return analysis.tokens.find((tok) => tok.index === activeTokenIndex) ?? null;
  }, [analysis.tokens, activeTokenIndex]);

  const summaryReport = useMemo(() => buildSummaryReport(analysis), [analysis]);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(s.fileTooLargeError(Math.round(MAX_FILE_BYTES / (1024 * 1024))));
      return;
    }
    try {
      const contents = await readText(file);
      setText(contents);
      setPinnedTokenIndex(null);
      setHoveredTokenIndex(null);
    } catch {
      setFileError(s.fileReadError);
    }
  }

  function handlePresetChange(preset: PricingPreset) {
    set('pricingPreset', preset);
    if (preset !== 'custom') {
      const rates = PRICING_RATES[preset];
      set('inputRate', rates.input);
      set('outputRate', rates.output);
    }
  }

  function handleInputRateChange(next: number) {
    set('inputRate', next);
    set('pricingPreset', 'custom');
  }

  function handleOutputRateChange(next: number) {
    set('outputRate', next);
    set('pricingPreset', 'custom');
  }

  const contextTone =
    analysis.context.status === 'over'
      ? 'danger'
      : analysis.context.status === 'warn'
        ? 'warn'
        : 'ok';

  const contextStatusLabel =
    analysis.context.status === 'over'
      ? s.contextStatusOver
      : analysis.context.status === 'warn'
        ? s.contextStatusWarn
        : s.contextStatusOk;

  const contextTextClass =
    analysis.context.status === 'over'
      ? 'text-danger'
      : analysis.context.status === 'warn'
        ? 'text-warn'
        : 'text-ok';

  const contextBarFillClass =
    analysis.context.status === 'over'
      ? 'bg-danger'
      : analysis.context.status === 'warn'
        ? 'bg-warn'
        : 'bg-accent';

  const percentDisplay = `${Math.min(999.9, analysis.context.percent).toFixed(
    analysis.context.percent >= 10 ? 1 : 2,
  )}%`;

  return (
    <ToolLayout className="flex flex-col gap-4">
      {/* Top KPI summary strip */}
      <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="label-caps text-ink-soft">{s.statTokens}</span>
            <Badge tone="info">{s.statApproxTag}</Badge>
          </div>
          <p
            data-testid="token-count"
            className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl"
          >
            {formatInteger(analysis.tokenCount)}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {s.perTokenDetail(
              analysis.tokenCount > 0 ? analysis.charsPerToken.toFixed(2) : '0.00',
              formatBytes(analysis.utf8Bytes),
            )}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statCharsWords}</span>
          <p className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl">
            {s.charsWordsValue(formatInteger(analysis.characters), formatInteger(analysis.words))}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {s.linesWordsDetail(analysis.lines)}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statContext}</span>
          <p
            data-testid="context-percent"
            className={cx(
              'font-mono text-xl font-semibold tracking-tight tabular sm:text-2xl',
              contextTextClass,
            )}
          >
            {percentDisplay}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {analysis.context.remaining >= 0
              ? s.contextRemaining(formatInteger(analysis.context.remaining))
              : s.contextOverflow(formatInteger(Math.abs(analysis.context.remaining)))}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="label-caps text-ink-soft">{s.statEstCost}</span>
          <p
            data-testid="total-cost"
            className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl"
          >
            {formatUsd(analysis.cost.totalCost)}
          </p>
          <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
            {s.costBatchDetail(formatInteger(analysis.cost.requests))}
          </p>
        </div>
      </div>

      {/* Main workspace grid */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
        {/* Left column: Prompt Input + Visual Token Map */}
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.promptPane}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.markdown,.json,.jsonl,.js,.jsx,.ts,.tsx,.py,.rb,.go,.rs,.java,.c,.cpp,.h,.cs,.php,.html,.css,.scss,.sql,.csv,.xml,.yaml,.yml,.toml,.ini,.env,.log,text/*"
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label={s.uploadFile}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<FileUp aria-hidden="true" />}
                  onClick={() => fileInputRef.current?.click()}
                  title={s.uploadFileHint}
                >
                  {s.uploadFile}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 aria-hidden="true" />}
                  disabled={text.length === 0}
                  onClick={() => {
                    setText('');
                    setFileError(null);
                    setPinnedTokenIndex(null);
                    setHoveredTokenIndex(null);
                  }}
                >
                  {s.clear}
                </Button>
              </div>
            }
          >
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-ink-faint">{s.samplesLabel}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={() => {
                    setText(s.sampleProseText);
                    setPinnedTokenIndex(null);
                    setHoveredTokenIndex(null);
                  }}
                >
                  {s.sampleProse}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setText(s.sampleCodeText);
                    setPinnedTokenIndex(null);
                    setHoveredTokenIndex(null);
                  }}
                >
                  {s.sampleCode}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setText(s.sampleJsonText);
                    setPinnedTokenIndex(null);
                    setHoveredTokenIndex(null);
                  }}
                >
                  {s.sampleJson}
                </Button>
              </div>

              {fileError ? (
                <Notice tone="danger" role="alert">
                  {fileError}
                </Notice>
              ) : null}

              <TextArea
                label={s.inputLabel}
                hideLabel
                value={text}
                onChange={(next) => {
                  setText(next);
                  setFileError(null);
                }}
                placeholder={s.inputPlaceholder}
                rows={9}
                mono={false}
              />

              <Select
                label={s.tokenizerLabel}
                value={values.tokenizer}
                onChange={(next) => {
                  set('tokenizer', next);
                  setPinnedTokenIndex(null);
                  setHoveredTokenIndex(null);
                }}
                options={TOKENIZER_OPTIONS}
                hint={PROFILE_HINTS[values.tokenizer]}
              />
            </div>
          </Pane>

          <Pane
            title={s.tokenMapPane}
            actions={
              <Toggle
                label={s.showWhitespace}
                checked={values.showWhitespace}
                onChange={(next) => set('showWhitespace', next)}
              />
            }
          >
            {analysis.tokens.length === 0 ? (
              <EmptyState title={s.tokenMapEmptyTitle}>{s.tokenMapEmptyText}</EmptyState>
            ) : (
              <div className="flex min-w-0 flex-col gap-3">
                <div
                  aria-live="polite"
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-sunken px-3 py-2 font-mono text-xs text-ink-soft"
                >
                  {selectedToken ? (
                    <>
                      <span className="font-medium text-ink">
                        {s.tokenSelectedSummary(
                          selectedToken.index,
                          tokenKindLabel(selectedToken.kind),
                          selectedToken.bytes,
                        )}
                      </span>
                      <code className="max-w-full truncate rounded bg-surface px-1.5 py-0.5 text-ink">
                        {JSON.stringify(selectedToken.text)}
                      </code>
                    </>
                  ) : (
                    <span>{s.tokenMapHoverHint}</span>
                  )}
                </div>

                <div
                  data-testid="token-map"
                  onMouseLeave={() => setHoveredTokenIndex(null)}
                  className="flex max-h-88 min-w-0 scrollbar-slim flex-wrap items-center gap-x-0.5 gap-y-1 overflow-y-auto rounded-md border border-line bg-sunken p-3 font-mono text-[13px] leading-6"
                >
                  {analysis.tokens.map((tok) => {
                    const isSelected = activeTokenIndex === tok.index;
                    const visible = formatVisibleToken(tok.text, values.showWhitespace);
                    const endsWithNewline = tok.text.includes('\n');
                    const ariaPreview = tok.text.trim();
                    return (
                      <Fragment key={tok.index}>
                        <button
                          type="button"
                          aria-label={s.tokenAriaLabel(
                            tok.index,
                            tokenKindLabel(tok.kind),
                            ariaPreview,
                          )}
                          aria-pressed={pinnedTokenIndex === tok.index}
                          onMouseEnter={() => setHoveredTokenIndex(tok.index)}
                          onFocus={() => setHoveredTokenIndex(tok.index)}
                          onBlur={() => setHoveredTokenIndex(null)}
                          onClick={() =>
                            setPinnedTokenIndex((prev) => (prev === tok.index ? null : tok.index))
                          }
                          style={tokenChipStyle(tok.index, isSelected)}
                          className="inline-flex min-h-7 max-w-full min-w-[25px] cursor-pointer items-center justify-center rounded-[4px] px-1 py-0.5 text-left break-all whitespace-pre-wrap transition-transform hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                        >
                          {visible.replace(/\n/g, '')}
                        </button>
                        {endsWithNewline ? (
                          <span className="h-0 basis-full" aria-hidden="true" />
                        ) : null}
                      </Fragment>
                    );
                  })}
                </div>

                {analysis.truncatedTokens > 0 ? (
                  <Notice tone="info">
                    {s.tokenTruncatedNotice(
                      formatInteger(analysis.tokens.length),
                      formatInteger(analysis.tokenCount),
                    )}
                  </Notice>
                ) : null}
              </div>
            )}
          </Pane>
        </div>

        {/* Right column: Context Window + API Cost Estimator + Encoding Comparison */}
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.contextPane}
            actions={<Badge tone={contextTone}>{contextStatusLabel}</Badge>}
          >
            <div className="flex min-w-0 flex-col gap-3.5">
              <Select
                label={s.contextWindowLabel}
                value={values.contextWindow}
                onChange={(next) => set('contextWindow', next)}
                options={CONTEXT_OPTIONS}
              />

              {values.contextWindow === 'custom' ? (
                <NumberInput
                  label={s.customContextLabel}
                  value={values.customContext}
                  onChange={(next) => set('customContext', next)}
                  min={128}
                  max={10_000_000}
                  step={1000}
                  unit={s.tokensUnit}
                />
              ) : null}

              <div className="flex min-w-0 flex-col gap-2">
                <div
                  role="meter"
                  aria-label={s.contextPane}
                  aria-valuemin={0}
                  aria-valuemax={analysis.context.limit}
                  aria-valuenow={Math.min(analysis.context.used, analysis.context.limit)}
                  className="relative h-2.5 w-full overflow-hidden rounded-full border border-line bg-sunken"
                >
                  <div
                    className="absolute inset-0 origin-left bg-ink-faint/45 transition-transform duration-150"
                    style={{
                      transform: `scaleX(${Math.min(1, (analysis.context.inputPercent + analysis.context.outputPercent) / 100)})`,
                    }}
                  />
                  <div
                    className={cx(
                      'absolute inset-0 origin-left transition-transform duration-150',
                      contextBarFillClass,
                    )}
                    style={{
                      transform: `scaleX(${Math.min(1, analysis.context.inputPercent / 100)})`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-xs text-ink-soft tabular">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cx('inline-block size-2 rounded-full', contextBarFillClass)}
                    />
                    {s.contextInputLegend(formatInteger(analysis.context.inputTokens))}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="inline-block size-2 rounded-full bg-ink-faint/55"
                    />
                    {s.contextOutputLegend(formatInteger(analysis.context.outputTokens))}
                  </span>
                </div>

                <p className={cx('font-mono text-xs font-medium tabular', contextTextClass)}>
                  {analysis.context.remaining >= 0
                    ? s.contextRemaining(formatInteger(analysis.context.remaining))
                    : s.contextOverflow(formatInteger(Math.abs(analysis.context.remaining)))}
                </p>
              </div>
            </div>
          </Pane>

          <Pane
            title={s.costPane}
            actions={
              <CopyButton text={summaryReport} label={s.copySummary} what={s.copySummaryWhat} />
            }
          >
            <div className="flex min-w-0 flex-col gap-3.5">
              <Select
                label={s.pricingPresetLabel}
                value={values.pricingPreset}
                onChange={handlePresetChange}
                options={PRICING_OPTIONS}
              />

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <NumberInput
                  label={s.inputRateLabel}
                  value={values.inputRate}
                  onChange={handleInputRateChange}
                  min={0}
                  max={1000}
                  step={0.05}
                  unit={s.rateUnit}
                />
                <NumberInput
                  label={s.outputRateLabel}
                  value={values.outputRate}
                  onChange={handleOutputRateChange}
                  min={0}
                  max={1000}
                  step={0.05}
                  unit={s.rateUnit}
                />
                <NumberInput
                  label={s.expectedOutputLabel}
                  value={values.expectedOutputTokens}
                  onChange={(next) => set('expectedOutputTokens', next)}
                  min={0}
                  max={10_000_000}
                  step={100}
                  unit={s.tokensUnit}
                />
                <NumberInput
                  label={s.requestsLabel}
                  value={values.requests}
                  onChange={(next) => set('requests', next)}
                  min={1}
                  max={100_000_000}
                  step={1}
                />
              </div>

              <dl className="flex min-w-0 flex-col divide-y divide-line rounded-md border border-line bg-sunken px-3 py-1 font-mono text-xs tabular">
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-ink-soft">{s.costInputRow}</dt>
                  <dd className="font-medium text-ink">{formatUsd(analysis.cost.inputCost)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-ink-soft">{s.costOutputRow}</dt>
                  <dd className="font-medium text-ink">{formatUsd(analysis.cost.outputCost)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="font-medium text-ink">{s.costPerRequestRow}</dt>
                  <dd className="font-semibold text-ink">{formatUsd(analysis.cost.perRequest)}</dd>
                </div>
                {analysis.cost.requests > 1 ? (
                  <div className="flex items-center justify-between gap-2 py-2">
                    <dt className="font-semibold text-accent-text">
                      {s.costBatchRow(formatInteger(analysis.cost.requests))}
                    </dt>
                    <dd className="font-semibold text-accent-text">
                      {formatUsd(analysis.cost.totalCost)}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </Pane>

          <Pane title={s.comparePane}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-ink-faint">
                    <th scope="col" className="pb-2 font-medium">
                      {s.compareColEncoding}
                    </th>
                    <th scope="col" className="pb-2 text-right font-medium">
                      {s.compareColTokens}
                    </th>
                    <th scope="col" className="pb-2 text-right font-medium">
                      {s.compareColRatio}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {analysis.profiles.map((row) => {
                    const active = row.profile === values.tokenizer;
                    return (
                      <tr
                        key={row.profile}
                        className={cx(
                          'transition-colors hover:bg-sunken/70',
                          active && 'bg-accent-soft/50',
                        )}
                      >
                        <td className="py-1.5 pr-2">
                          <button
                            type="button"
                            onClick={() => {
                              set('tokenizer', row.profile);
                              setPinnedTokenIndex(null);
                              setHoveredTokenIndex(null);
                            }}
                            className="flex min-h-6 min-w-0 cursor-pointer items-center gap-2 text-left font-medium text-ink hover:text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <span className="truncate">{row.label}</span>
                            {active ? <Badge tone="info">{s.compareActive}</Badge> : null}
                          </button>
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-medium text-ink tabular">
                          {formatInteger(row.tokens)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono text-ink-soft tabular">
                          {row.tokens > 0 ? row.charsPerToken.toFixed(2) : '0.00'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Pane>
        </div>
      </div>

      <Notice tone="info">{s.estimateNotice}</Notice>
    </ToolLayout>
  );
}
