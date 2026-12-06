'use client';

import { Minus, Play, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Button,
  ColorInput,
  CopyButton,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Slider,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  LIMITS,
  MAX_FRAMES,
  addFrame,
  buildCss,
  parseFrames,
  removeFrame,
  serializeFrames,
  updateFrame,
  webAnimation,
  type Frame,
} from './logic';
import { fields } from './options';
import { s } from './strings';

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export default function CssKeyframesGenerator() {
  const { values, set, reset, pristine } = useFieldValues(fields, { persist: 'hash' });
  const [selected, setSelected] = useState(0);
  const [plays, setPlays] = useState(0);
  const [reduced] = useState(prefersReducedMotion);
  const [cannotAnimate, setCannotAnimate] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const frames = parseFrames(values.frames);
  const index = Math.min(selected, frames.length - 1);
  const frame = frames[index];

  let css = '';
  let failure: unknown = null;
  let animation: ReturnType<typeof webAnimation> | null = null;
  try {
    css = buildCss(values);
    animation = webAnimation(values);
  } catch (error) {
    failure = error;
  }
  const animationKey = animation ? JSON.stringify(animation) : '';
  const nothingAnimated = !values.useTransform && !values.useOpacity && !values.useColor;

  useEffect(() => {
    const element = box.current;
    if (!element || !animation || (reduced && plays === 0)) return;
    if (typeof element.animate !== 'function') {
      setCannotAnimate(true);
      return;
    }
    const running = element.animate(animation.keyframes, animation.timing);
    return () => running.cancel();
    // The animation is compared by its serialised form; `plays` restarts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animationKey, plays, reduced]);

  function commit(next: Frame[], nextIndex: number) {
    set('frames', serializeFrames(next));
    setSelected(nextIndex);
  }

  function change(patch: Partial<Frame>) {
    const result = updateFrame(frames, index, patch);
    commit(result.frames, result.index);
  }

  const added = frames.length < MAX_FRAMES ? addFrame(frames) : null;

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
        <Pane
          title={s.settingsTitle}
          actions={
            <IconButton
              label={s.reset}
              icon={<RotateCcw aria-hidden="true" />}
              disabled={pristine}
              onClick={() => {
                reset();
                setSelected(0);
              }}
            />
          }
        >
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>
      </div>

      <div className="flex min-w-0 flex-col gap-4 max-lg:order-1">
        <Pane
          title={s.previewTitle}
          actions={
            <Button
              variant="ghost"
              size="sm"
              icon={<Play aria-hidden="true" />}
              disabled={!animation}
              onClick={() => setPlays((count) => count + 1)}
            >
              {s.play}
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            <div className="flex h-56 items-center justify-center overflow-hidden rounded-md bg-sunken">
              <div
                ref={box}
                role="img"
                aria-label={s.previewAlt(values.name)}
                className="size-16 rounded-lg bg-accent"
                style={
                  values.useColor && frames[0] ? { backgroundColor: frames[0].color } : undefined
                }
              />
            </div>
            {failure ? <ErrorNotice error={failure} /> : null}
            {nothingAnimated ? <Notice tone="warn">{s.nothingAnimated}</Notice> : null}
            {reduced ? <Notice>{s.reducedMotion}</Notice> : null}
            {cannotAnimate ? <Notice tone="warn">{s.noAnimation}</Notice> : null}
          </div>
        </Pane>

        <Pane
          title={s.timelineTitle}
          actions={
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus aria-hidden="true" />}
                disabled={!added}
                onClick={() => added && commit(added.frames, added.index)}
              >
                {s.addFrame}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Minus aria-hidden="true" />}
                disabled={frames.length <= 2}
                onClick={() => commit(removeFrame(frames, index), Math.max(0, index - 1))}
              >
                {s.removeFrame}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <div className="relative mx-4 h-14">
              <div className="absolute top-3.5 right-0 left-0 h-1 rounded-full bg-line" />
              {frames.map((f, i) => (
                <button
                  key={f.offset}
                  type="button"
                  aria-pressed={i === index}
                  aria-label={s.frameButton(f.offset, i === index)}
                  onClick={() => setSelected(i)}
                  className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-1.5 p-1"
                  style={{ left: `${f.offset}%` }}
                >
                  <span
                    aria-hidden="true"
                    className={
                      i === index
                        ? 'size-5 rotate-45 rounded-xs border-2 border-accent-strong bg-accent'
                        : 'size-5 rotate-45 rounded-xs border-2 border-line-strong bg-surface'
                    }
                  />
                  <span aria-hidden="true" className="font-mono text-2xs text-ink-soft tabular">
                    {s.offsetLabel(f.offset)}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-sm text-ink-soft">{s.timelineHint}</p>
          </div>
        </Pane>

        {frame ? (
          <Pane title={s.frameTitle(frame.offset)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Slider
                label={s.offset}
                value={frame.offset}
                min={0}
                max={100}
                unit={s.percent}
                onChange={(offset) => change({ offset })}
              />
              {values.useOpacity ? (
                <Slider
                  label={s.opacity}
                  value={frame.opacity}
                  min={LIMITS.opacity.min}
                  max={LIMITS.opacity.max}
                  step={0.05}
                  onChange={(opacity) => change({ opacity })}
                />
              ) : null}
              {values.useTransform ? (
                <>
                  <Slider
                    label={s.moveX}
                    value={frame.x}
                    min={LIMITS.x.min}
                    max={LIMITS.x.max}
                    unit={s.px}
                    onChange={(x) => change({ x })}
                  />
                  <Slider
                    label={s.moveY}
                    value={frame.y}
                    min={LIMITS.y.min}
                    max={LIMITS.y.max}
                    unit={s.px}
                    onChange={(y) => change({ y })}
                  />
                  <Slider
                    label={s.scale}
                    value={frame.scale}
                    min={LIMITS.scale.min}
                    max={LIMITS.scale.max}
                    step={0.05}
                    onChange={(scale) => change({ scale })}
                  />
                  <Slider
                    label={s.rotate}
                    value={frame.rotate}
                    min={LIMITS.rotate.min}
                    max={LIMITS.rotate.max}
                    unit={s.deg}
                    onChange={(rotate) => change({ rotate })}
                  />
                </>
              ) : null}
              {values.useColor ? (
                <ColorInput
                  label={s.color}
                  value={frame.color}
                  onChange={(color) => change({ color })}
                />
              ) : null}
            </div>
          </Pane>
        ) : null}

        <Pane
          title={s.cssTitle}
          flush
          actions={<CopyButton text={css} label={s.copy} variant="ghost" disabled={!css} />}
        >
          <pre
            tabIndex={0}
            className="max-h-96 scrollbar-slim overflow-auto p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
          >
            {css}
          </pre>
        </Pane>
      </div>
    </ToolLayout>
  );
}
