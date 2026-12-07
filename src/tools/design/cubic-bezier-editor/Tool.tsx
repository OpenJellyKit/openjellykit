'use client';

import { Play, RotateCcw } from 'lucide-react';
import { useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { code } from '@/lib/strings';
import {
  Button,
  CopyButton,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Select,
  TextInput,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  STARTS,
  clampPoint,
  cubicBezier,
  keywordFor,
  leavesBand,
  parseTimingFunction,
  snippets,
  type Curve,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** Size of the unit square in SVG units, and the room left and right of it. */
const UNIT = 200;
const PAD = 24;

const START_LABELS: Record<string, string> = {
  linear: s.linear,
  ease: s.ease,
  'ease-in': s.easeIn,
  'ease-out': s.easeOut,
  'ease-in-out': s.easeInOut,
  overshoot: s.overshoot,
  anticipate: s.anticipate,
  snappy: s.snappy,
};

const START_OPTIONS = [
  { value: '', label: s.chooseCurve },
  ...Object.keys(STARTS).map((value) => ({ value, label: START_LABELS[value] ?? value })),
];

type Range = { low: number; high: number };

function rangeFor(curve: Curve): Range {
  return {
    low: Math.min(-0.25, curve.y1, curve.y2) - 0.05,
    high: Math.max(1.25, curve.y1, curve.y2) + 0.05,
  };
}

function matchingStart(curve: Curve): string {
  for (const [name, start] of Object.entries(STARTS)) {
    if (
      start.x1 === curve.x1 &&
      start.y1 === curve.y1 &&
      start.x2 === curve.x2 &&
      start.y2 === curve.y2
    ) {
      return name;
    }
  }
  return '';
}

function CodePane({ title, text }: { title: string; text: string }) {
  return (
    <Pane title={title} flush actions={<CopyButton text={text} label={s.copy} variant="ghost" />}>
      <pre
        tabIndex={0}
        className="scrollbar-slim overflow-auto p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
      >
        {text}
      </pre>
    </Pane>
  );
}

export default function CubicBezierEditor() {
  const { values, patch, set, reset, pristine } = useFieldValues(fields, { persist: 'hash' });
  const curve: Curve = { x1: values.x1, y1: values.y1, x2: values.x2, y2: values.y2 };
  const [dragging, setDragging] = useState<{ handle: 1 | 2; range: Range } | null>(null);
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState<unknown>(null);
  const [cannotAnimate, setCannotAnimate] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const curveDot = useRef<HTMLDivElement>(null);
  const linearDot = useRef<HTMLDivElement>(null);

  // While a handle is held, the drawing keeps the scale it had when the drag began,
  // so the plot does not rescale under the pointer.
  const range = dragging?.range ?? rangeFor(curve);
  const height = (range.high - range.low) * UNIT;
  const toX = (x: number) => PAD + x * UNIT;
  const toY = (y: number) => (range.high - y) * UNIT;

  function pointFrom(event: ReactPointerEvent<SVGElement>) {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return clampPoint((point.x - PAD) / UNIT, range.high - point.y / UNIT);
  }

  function grab(handle: 1 | 2, event: ReactPointerEvent<SVGElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; dragging still works.
    }
    setDragging({ handle, range: rangeFor(curve) });
  }

  function move(event: ReactPointerEvent<SVGElement>) {
    if (!dragging) return;
    const point = pointFrom(event);
    if (!point) return;
    if (dragging.handle === 1) patch({ x1: point.x, y1: point.y });
    else patch({ x2: point.x, y2: point.y });
  }

  function play() {
    const pairs: [HTMLDivElement | null, string][] = [
      [curveDot.current, cubicBezier(curve)],
      [linearDot.current, 'linear'],
    ];
    for (const [dot, easing] of pairs) {
      if (!dot) continue;
      if (typeof dot.animate !== 'function') {
        setCannotAnimate(true);
        return;
      }
      const track = dot.parentElement?.clientWidth ?? 0;
      const distance = Math.max(0, track - dot.offsetWidth);
      for (const running of dot.getAnimations?.() ?? []) running.cancel();
      dot.animate(
        [{ transform: 'translateX(0px)' }, { transform: code`translateX(${distance}px)` }],
        {
          duration: values.duration,
          easing,
          fill: 'forwards',
        },
      );
    }
  }

  function applyPasted(event: FormEvent) {
    event.preventDefault();
    try {
      patch(parseTimingFunction(pasted));
      setPasteError(null);
    } catch (error) {
      setPasteError(error);
    }
  }

  const out = snippets(curve, values.duration);
  const keyword = keywordFor(curve);
  const fn = cubicBezier(curve);

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
        <Pane
          title={s.controlsTitle}
          actions={
            <IconButton
              label={s.reset}
              icon={<RotateCcw aria-hidden="true" />}
              disabled={pristine}
              onClick={reset}
            />
          }
        >
          <div className="flex flex-col gap-4">
            <Select
              label={s.startFrom}
              value={matchingStart(curve)}
              options={START_OPTIONS}
              onChange={(name) => {
                const start = STARTS[name];
                if (start && Object.hasOwn(STARTS, name)) patch({ ...start });
              }}
            />
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
            <form className="flex flex-col gap-2" onSubmit={applyPasted}>
              <TextInput
                label={s.paste}
                hint={s.pasteHint}
                value={pasted}
                mono
                maxLength={200}
                onChange={setPasted}
              />
              <Button type="submit" className="self-start">
                {s.apply}
              </Button>
              {pasteError ? <ErrorNotice error={pasteError} /> : null}
            </form>
          </div>
        </Pane>
      </div>

      <div className="flex min-w-0 flex-col gap-4 max-lg:order-1">
        <Pane title={s.curveTitle} footer={<span>{fn}</span>}>
          <div className="flex flex-col items-center gap-3">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${UNIT + PAD * 2} ${height}`}
              role="img"
              aria-label={s.curveAlt(fn)}
              className="h-auto w-full max-w-sm touch-none overflow-visible select-none"
              onPointerMove={move}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
              onLostPointerCapture={() => setDragging(null)}
            >
              <rect
                x={toX(0)}
                y={toY(1)}
                width={UNIT}
                height={UNIT}
                className="fill-sunken stroke-line"
                strokeWidth={1}
              />
              <line
                x1={toX(0)}
                y1={toY(0)}
                x2={toX(1)}
                y2={toY(1)}
                className="stroke-line"
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <line
                x1={toX(0)}
                y1={toY(0)}
                x2={toX(curve.x1)}
                y2={toY(curve.y1)}
                className="stroke-ink-faint"
                strokeWidth={1.5}
              />
              <line
                x1={toX(1)}
                y1={toY(1)}
                x2={toX(curve.x2)}
                y2={toY(curve.y2)}
                className="stroke-ink-faint"
                strokeWidth={1.5}
              />
              <path
                d={`M ${toX(0)} ${toY(0)} C ${toX(curve.x1)} ${toY(curve.y1)} ${toX(curve.x2)} ${toY(curve.y2)} ${toX(1)} ${toY(1)}`}
                className="fill-none stroke-accent"
                strokeWidth={3}
                strokeLinecap="round"
              />
              {([1, 2] as const).map((handle) => {
                const x = handle === 1 ? curve.x1 : curve.x2;
                const y = handle === 1 ? curve.y1 : curve.y2;
                return (
                  <g key={handle} className="cursor-grab active:cursor-grabbing">
                    <circle
                      cx={toX(x)}
                      cy={toY(y)}
                      r={18}
                      fill="transparent"
                      onPointerDown={(event) => grab(handle, event)}
                    />
                    <circle
                      cx={toX(x)}
                      cy={toY(y)}
                      r={8}
                      className="pointer-events-none fill-surface stroke-accent"
                      strokeWidth={3}
                    />
                  </g>
                );
              })}
            </svg>
            <p className="text-sm text-ink-soft">{s.dragHint}</p>
          </div>
        </Pane>

        <Pane
          title={s.motionTitle}
          actions={
            <Button variant="ghost" size="sm" icon={<Play aria-hidden="true" />} onClick={play}>
              {s.play}
            </Button>
          }
        >
          <div className="flex flex-col gap-4">
            {[
              { label: s.yourCurve, ref: curveDot, accent: true },
              { label: s.linearReference, ref: linearDot, accent: false },
            ].map((row) => (
              <div key={row.label} className="flex flex-col gap-1.5">
                <span className="text-sm text-ink-soft">{row.label}</span>
                <div className="relative h-8 rounded-md bg-sunken">
                  <div
                    ref={row.ref}
                    className={
                      row.accent
                        ? 'absolute top-1 left-0 size-6 rounded-full bg-accent'
                        : 'absolute top-1 left-0 size-6 rounded-full bg-ink-faint'
                    }
                  />
                </div>
              </div>
            ))}
            {cannotAnimate ? <Notice tone="warn">{s.noAnimation}</Notice> : null}
            {keyword ? (
              <Notice role="status">{s.sameAs(keyword)}</Notice>
            ) : leavesBand(curve) ? (
              <Notice role="status">{s.overshoots}</Notice>
            ) : null}
          </div>
        </Pane>

        <CodePane title={s.timingTitle} text={out.timing} />
        <CodePane title={s.transitionTitle} text={out.transition} />
        <CodePane title={s.animationTitle} text={out.animation} />
      </div>
    </ToolLayout>
  );
}
