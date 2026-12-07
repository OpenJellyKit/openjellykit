'use client';

import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cx } from '@/lib/cx';
import { clamp } from '@/lib/format';
import { code } from '@/lib/strings';
import { s } from './strings';

export type StageView = 'svg' | 'split' | 'side' | 'outline';

export type StageProps = {
  view: StageView;
  /** Whether transparent parts show the checkerboard, or the plain surface. */
  checker: boolean;
  name: string;
  /** The picture that was traced, as a URL an `<img>` can show. */
  originalUrl: string;
  /** The traced SVG file, likewise. Shown as an image, so nothing in it can run. */
  svgUrl: string;
  /** Every traced path as path data, and how many there are. */
  outline: string;
  paths: number;
  /** The SVG's viewBox. */
  width: number;
  height: number;
  /** Where the divider of the split view stands: the share, 0 to 100, that shows the original. */
  split: number;
  onSplit: (value: number) => void;
};

const chip =
  'pointer-events-none absolute top-2 rounded-md bg-surface/90 px-2 py-0.5 text-2xs font-medium text-ink shadow-lift';

/** The preview: the SVG alone, against the original, beside it, or as bare outlines. */
export function Stage(props: StageProps) {
  const { view, checker, name, originalUrl, svgUrl, width, height } = props;
  const backdrop = checker ? 'checker' : 'bg-sunken';
  const aspect = code`${width} / ${height}`;
  // A tall picture is kept within the window: its width is capped so its height fits.
  const box = { aspectRatio: aspect, maxWidth: code`min(100%, calc(62vh * ${width / height}))` };

  if (view === 'side') {
    return (
      <div className="grid gap-3 p-3 sm:grid-cols-2 sm:p-4">
        {[
          { url: originalUrl, label: s.original, alt: s.originalAlt(name) },
          { url: svgUrl, label: s.traced, alt: s.svgAlt(name) },
        ].map((side) => (
          <figure key={side.label} className="flex min-w-0 flex-col gap-1.5">
            <figcaption className="label-caps">{side.label}</figcaption>
            <div className={cx('flex items-center justify-center rounded-md', backdrop)}>
              <img
                src={side.url}
                alt={side.alt}
                draggable={false}
                className="block w-full"
                style={box}
              />
            </div>
          </figure>
        ))}
      </div>
    );
  }

  return (
    <div className={cx('flex items-center justify-center p-3 sm:p-4', backdrop)}>
      <div data-trace-stage={view} className="relative w-full shadow-lift" style={box}>
        {view === 'outline' ? (
          <svg
            viewBox={code`0 0 ${width} ${height}`}
            role="img"
            aria-label={s.outlineAlt(name, props.paths)}
            className="absolute inset-0 block size-full bg-surface text-ink"
          >
            <path
              d={props.outline}
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : (
          <img
            src={svgUrl}
            alt={s.svgAlt(name)}
            draggable={false}
            className="absolute inset-0 block size-full"
          />
        )}
        {view === 'split' ? (
          <SplitLayer originalUrl={originalUrl} split={props.split} onSplit={props.onSplit} />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The original over the left part of the SVG, and the divider between them. The whole layer is
 * the slider: a press or a drag anywhere moves the divider there, and the arrow keys move it too.
 */
function SplitLayer({
  originalUrl,
  split,
  onSplit,
}: {
  originalUrl: string;
  split: number;
  onSplit: (value: number) => void;
}) {
  const dragging = useRef(false);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0) return;
    onSplit(Math.round(clamp(((event.clientX - bounds.left) / bounds.width) * 100, 0, 100)));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    let next: number | null = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = split - step;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = split + step;
    else if (event.key === 'PageDown') next = split - 10;
    else if (event.key === 'PageUp') next = split + 10;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;
    if (next === null) return;
    event.preventDefault();
    onSplit(clamp(next, 0, 100));
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={s.splitLabel}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={split}
      aria-valuetext={s.splitValue(split)}
      data-trace-split=""
      // Sideways is the divider's; up and down stay the page's, so a phone can still scroll.
      className="group absolute inset-0 cursor-ew-resize touch-pan-y rounded-xs outline-none select-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      style={{ WebkitTouchCallout: 'none' }}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        dragging.current = true;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // A pointer the browser does not track cannot be captured; dragging still works.
        }
        follow(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current) follow(event);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onLostPointerCapture={() => {
        dragging.current = false;
      }}
    >
      <img
        src={originalUrl}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 block size-full"
        style={{ clipPath: code`inset(0 ${100 - split}% 0 0)` }}
      />
      <span aria-hidden="true" className={cx(chip, 'left-2')}>
        {s.original}
      </span>
      <span aria-hidden="true" className={cx(chip, 'right-2')}>
        {s.traced}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent"
        style={{ left: code`${split}%` }}
      >
        <span className="absolute top-1/2 left-1/2 flex h-9 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-full border border-accent-line bg-surface shadow-lift">
          <span className="h-3.5 w-px bg-ink-faint" />
          <span className="h-3.5 w-px bg-ink-faint" />
        </span>
      </span>
    </div>
  );
}
