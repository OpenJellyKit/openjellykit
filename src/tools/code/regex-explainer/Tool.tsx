'use client';

import { Eraser, Sparkles, Spline } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ToolError } from '@/lib/errors';
import {
  EmptyState,
  ErrorNotice,
  IconButton,
  Notice,
  Pane,
  Readout,
  ReadoutStatus,
  Spinner,
  TextInput,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
} from '@/ui';
import { explainRegex, explanationReadout, readInput, type Token } from './logic';
import { fields } from './options';
import type { Diagram, Shape } from './railroad';
import { s } from './strings';

const RECT_CLASS: Record<Extract<Shape, { kind: 'rect' }>['tone'], string> = {
  literal: 'fill-surface stroke-ink-soft',
  set: 'fill-accent-soft stroke-accent',
  assert: 'fill-sunken stroke-ink-faint',
  ref: 'fill-warn-soft stroke-warn',
  group: 'fill-none stroke-line-strong',
  look: 'fill-none stroke-ink-faint',
};

function TokenList({ tokens, depth }: { tokens: Token[]; depth: number }) {
  return (
    <ul
      className={
        depth === 0
          ? 'flex flex-col gap-1.5'
          : 'mt-1.5 flex flex-col gap-1.5 border-l border-line pl-3'
      }
    >
      {tokens.map((token, index) => (
        <li key={index} className="min-w-0 text-sm text-ink">
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {token.source ? (
              <code className="rounded-sm bg-sunken px-1.5 py-0.5 font-mono text-[13px] break-all text-accent-text">
                {token.source}
              </code>
            ) : null}
            <span className="min-w-0">{token.text}</span>
          </span>
          {token.children.length > 0 ? (
            <TokenList tokens={token.children} depth={depth + 1} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RailroadDiagram({ diagram }: { diagram: Diagram }) {
  return (
    <div
      className="scrollbar-slim overflow-x-auto"
      role="group"
      tabIndex={0}
      aria-label={s.diagramTitle}
    >
      <svg
        role="img"
        aria-label={s.diagramAlt}
        width={diagram.width}
        height={diagram.height}
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        className="block max-w-none"
      >
        {diagram.shapes.map((shape, index) => {
          if (shape.kind === 'path') {
            return (
              <path
                key={index}
                d={shape.d}
                className="fill-none stroke-ink-soft"
                strokeWidth={1.5}
              />
            );
          }
          if (shape.kind === 'rect') {
            const framed = shape.tone === 'group' || shape.tone === 'look';
            return (
              <rect
                key={index}
                x={shape.x}
                y={shape.y}
                width={shape.w}
                height={shape.h}
                rx={shape.tone === 'assert' ? shape.h / 2 : framed ? 6 : 4}
                strokeWidth={framed ? 1 : 1.25}
                strokeDasharray={framed ? '4 3' : undefined}
                className={RECT_CLASS[shape.tone]}
              />
            );
          }
          return (
            <text
              key={index}
              x={shape.x}
              y={shape.y}
              textAnchor={shape.role === 'box' ? 'middle' : 'start'}
              className={
                shape.role === 'box'
                  ? 'fill-ink font-mono text-[12px]'
                  : 'fill-ink-soft text-[11px]'
              }
              style={{ whiteSpace: 'pre' }}
            >
              {shape.text}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export default function RegexExplainer() {
  const { values, set, patch } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [refusal, setRefusal] = useState<ToolError | null>(null);

  function takePattern(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) set('pattern', next);
  }

  const job = useMemo(
    () => readInput(values.pattern, values.flags),
    [values.pattern, values.flags],
  );
  const { outcome, pending } = useLiveResult(
    job,
    async (current) => (current.source === '' ? null : explainRegex(current.source, current.flags)),
    150,
  );

  const result = outcome?.ok ? outcome.value : null;
  const error = refusal ?? (outcome && !outcome.ok ? outcome.error : null);
  const readout = result ? explanationReadout(result) : null;
  const empty = values.pattern === '';

  return (
    <ToolLayout>
      <Pane
        title={s.inputTitle}
        actions={
          <>
            <IconButton
              label={s.loadSample}
              icon={<Sparkles aria-hidden="true" />}
              onClick={() => {
                setRefusal(null);
                patch({ pattern: s.samplePattern, flags: '' });
              }}
            />
            <IconButton
              label={s.clear}
              icon={<Eraser aria-hidden="true" />}
              disabled={empty && values.flags === ''}
              onClick={() => {
                setRefusal(null);
                patch({ pattern: '', flags: '' });
              }}
            />
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <TextInput
            label={s.patternLabel}
            value={values.pattern}
            onChange={takePattern}
            placeholder={s.patternPlaceholder}
            hint={s.patternHelp}
            mono
          />
          <TextInput
            label={s.flagsLabel}
            value={values.flags}
            onChange={(next) => set('flags', next)}
            hint={s.flagsHelp}
            maxLength={12}
            mono
          />
        </div>
      </Pane>

      <ReadoutStatus summary={error || empty ? undefined : readout?.summary} />

      <Pane title={s.explanationTitle}>
        {error ? (
          <ErrorNotice error={error} />
        ) : empty ? (
          <EmptyState icon={<Spline aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        ) : result && readout ? (
          <div className="flex flex-col gap-5">
            <Readout data={{ ...readout, summary: undefined }} />
            <section aria-label={s.tokensTitle} className="flex flex-col gap-2">
              <h4 className="label-caps text-ink-soft">{s.tokensTitle}</h4>
              <TokenList tokens={result.tokens} depth={0} />
            </section>
          </div>
        ) : pending ? (
          <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Spinner />
            {s.working}
          </p>
        ) : null}
      </Pane>

      {result && !error ? (
        <Pane title={s.diagramTitle}>
          <div className="flex flex-col gap-3">
            <p className="text-xs text-ink-soft">{s.diagramHelp}</p>
            {result.diagram ? (
              <RailroadDiagram diagram={result.diagram} />
            ) : (
              <Notice tone="info">{result.diagramNote}</Notice>
            )}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
