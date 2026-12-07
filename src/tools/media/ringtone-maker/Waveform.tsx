'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Peaks } from '@/engines/audio-analysis';
import { cx } from '@/lib/cx';
import { releaseCanvas } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import { code } from '@/lib/strings';
import {
  barLevels,
  clockText,
  dragTime,
  envelopeAt,
  moveEnd,
  moveStart,
  nudged,
  rulerTicks,
  slideSelection,
  type Selection,
} from './logic';
import { s } from './strings';

/** A bar of the waveform and the space after it, in CSS pixels. */
const BAR = 2;
const GAP = 1;
/**
 * Room kept on each side of the waveform, so that a handle at the very start or end of the track
 * still has its whole 44 px target inside the pane.
 */
const GUTTER = 30;
/** How much of a handle's 44 px target lies outside the selection: where its grip is drawn. */
const OUTSIDE = 30;

type Palette = { accent: string; faint: string };

/** The plain colors used where a browser's canvas cannot read the theme's own. */
const FALLBACK: Palette = { accent: '#0b7c78', faint: '#6b7280' };

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    accent: token('--accent', FALLBACK.accent),
    faint: token('--ink-faint', FALLBACK.faint),
  };
}

/** The theme's colors for the canvas, read again whenever the theme changes. */
function usePalette(): Palette {
  const [palette, setPalette] = useState<Palette>(FALLBACK);
  useEffect(() => {
    const update = () => setPalette(readPalette());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', update);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', update);
    };
  }, []);
  return palette;
}

type Size = { width: number; height: number };

type Drag =
  | { kind: 'start' | 'end'; pointer: number; grip: number }
  | { kind: 'slide'; pointer: number; grip: number };

export type WaveformProps = {
  name: string;
  /** The track's waveform, or null while it is still being worked out. */
  peaks: Peaks | null;
  /** Length of the track in seconds. */
  duration: number;
  selection: Selection;
  /** The fades as volume points over the selection, drawn into its bars; null for none. */
  envelope: Float32Array | null;
  onChange: (selection: Selection) => void;
  /** Where the preview is, in seconds of the track; null while nothing plays. */
  position: (() => number) | null;
};

/**
 * The track as a waveform with the ringtone marked on it. It holds no selection of its own: it
 * shows the one it is given and reports every drag and key as a new one.
 */
export function Waveform({
  name,
  peaks,
  duration,
  selection,
  envelope,
  onChange,
  position,
}: WaveformProps) {
  const track = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [dragging, setDragging] = useState<Drag['kind'] | null>(null);
  const palette = usePalette();

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const bars = size ? Math.max(1, Math.floor((size.width + GAP) / (BAR + GAP))) : 0;
  const levels = useMemo(() => (peaks && bars > 0 ? barLevels(peaks, bars) : null), [peaks, bars]);
  const { start, end } = selection;

  useEffect(() => {
    const element = canvasRef.current;
    return () => releaseCanvas(element);
  }, []);

  // The waveform is redrawn with the selection: its bars change color, and the fades shape them.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || !levels) return;
    const frame = requestAnimationFrame(() => {
      const scale = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(size.width * scale);
      canvas.height = Math.round(size.height * scale);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, size.width, size.height);
      const middle = size.height / 2;
      const tallest = Math.max(4, middle - 8);
      const bar = (index: number, half: number) =>
        context.fillRect(index * (BAR + GAP), middle - half, BAR, half * 2);
      for (let index = 0; index < levels.length; index += 1) {
        const time = ((index + 0.5) / levels.length) * duration;
        const half = Math.max(1, (levels[index] ?? 0) * tallest);
        if (time < start || time > end) {
          context.globalAlpha = 0.5;
          context.fillStyle = FALLBACK.faint;
          context.fillStyle = palette.faint;
          bar(index, half);
          continue;
        }
        context.fillStyle = FALLBACK.accent;
        context.fillStyle = palette.accent;
        const volume = envelopeAt(envelope, (time - start) / Math.max(end - start, 0.001));
        if (volume < 0.995) {
          // What a fade takes away stays as a ghost, so the cut is still seen whole.
          context.globalAlpha = 0.26;
          bar(index, half);
        }
        context.globalAlpha = 1;
        bar(index, Math.max(1, half * volume));
      }
      context.globalAlpha = 1;
    });
    return () => cancelAnimationFrame(frame);
  }, [levels, size, palette, duration, start, end, envelope]);

  // The playhead is moved straight in the DOM: React need not re-render 60 times a second.
  useEffect(() => {
    const line = playhead.current;
    if (!line) return;
    if (!position || !size) {
      line.style.visibility = 'hidden';
      return;
    }
    let frame = 0;
    const draw = () => {
      const x = (position() / duration) * size.width;
      line.style.visibility = 'visible';
      line.style.transform = code`translateX(${x.toFixed(1)}px)`;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      line.style.visibility = 'hidden';
    };
  }, [position, duration, size]);

  function timeAt(event: { clientX: number }): number {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return 0;
    return ((event.clientX - box.left) / box.width) * duration;
  }

  function capture(event: ReactPointerEvent<HTMLElement>) {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; the drag still works.
    }
  }

  function begin(next: Drag) {
    drag.current = next;
    setDragging(next.kind);
  }

  function grabHandle(event: ReactPointerEvent<HTMLElement>, kind: 'start' | 'end') {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    capture(event);
    event.currentTarget.focus({ preventScroll: true });
    // Where on the handle it was taken hold of, so the edge does not jump to the pointer.
    begin({ kind, pointer: event.pointerId, grip: timeAt(event) - selection[kind] });
  }

  function grabTrack(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    capture(event);
    const at = timeAt(event);
    if (at > start && at < end) {
      begin({ kind: 'slide', pointer: event.pointerId, grip: at - start });
      return;
    }
    // Outside the selection, the nearer edge comes to the pointer and follows it.
    const kind = at <= start ? 'start' : 'end';
    begin({ kind, pointer: event.pointerId, grip: 0 });
    report(kind, at);
  }

  function report(kind: Drag['kind'], at: number) {
    const time = dragTime(at, duration);
    const next =
      kind === 'start'
        ? moveStart(selection, time, duration)
        : kind === 'end'
          ? moveEnd(selection, time, duration)
          : slideSelection(selection, time, duration);
    if (next.start !== start || next.end !== end) onChange(next);
  }

  function move(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    report(active.kind, timeAt(event) - active.grip);
  }

  function finish(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = null;
    setDragging(null);
  }

  function keys(event: KeyboardEvent<HTMLDivElement>, kind: 'start' | 'end') {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const next = nudged(selection[kind], event.key, event.shiftKey, { min: 0, max: duration });
    if (next === null) return;
    event.preventDefault();
    report(kind, next);
  }

  const percent = (time: number) => code`${((time / duration) * 100).toFixed(4)}%`;
  const trackLength = clockText(duration);
  // Two handles close together overlap. The one that still has somewhere to go stays on top.
  const startOnTop = start + end > duration;
  const ticks = rulerTicks(duration, size && size.width < 420 ? 4 : 7);

  const handle = (kind: 'start' | 'end') => {
    const isStart = kind === 'start';
    const held = dragging === kind;
    return (
      <div
        role="slider"
        tabIndex={0}
        data-wave-handle={kind}
        aria-label={isStart ? s.startHandle : s.endHandle}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 10) / 10}
        aria-valuenow={Math.round(selection[kind] * 10) / 10}
        aria-valuetext={s.handleValue(clockText(selection[kind]), trackLength)}
        className={cx(
          'group absolute inset-y-0 w-11 cursor-ew-resize touch-none outline-none',
          isStart === startOnTop ? 'z-20' : 'z-10',
        )}
        style={{ left: percent(selection[kind]), marginLeft: isStart ? -OUTSIDE : OUTSIDE - 44 }}
        onPointerDown={(event) => grabHandle(event, kind)}
        onKeyDown={(event) => keys(event, kind)}
      >
        {/* The edge of the selection: a hairline the full height of the stage. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent"
          style={isStart ? { left: OUTSIDE - 2 } : { left: 44 - OUTSIDE }}
        />
        {/* The grip, drawn outside the selection so it never covers what is kept. */}
        <span
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute top-1/2 flex h-14 w-3.5 -translate-y-1/2 items-center justify-center gap-[3px] bg-accent text-on-accent shadow-lift glide group-hover:bg-accent-strong group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-accent',
            isStart ? 'rounded-l-md' : 'rounded-r-md',
            held && 'bg-accent-strong',
          )}
          style={isStart ? { left: OUTSIDE - 14 } : { left: 44 - OUTSIDE }}
        >
          <span className="h-5 w-px rounded-full bg-current opacity-80" />
          <span className="h-5 w-px rounded-full bg-current opacity-80" />
        </span>
      </div>
    );
  };

  return (
    <div className="bg-sunken/50 pt-4 select-none" style={{ paddingInline: GUTTER }}>
      <div
        ref={track}
        data-wave-stage=""
        className="relative h-36 cursor-ew-resize touch-none sm:h-44"
        style={{ WebkitTouchCallout: 'none' }}
        onPointerDown={grabTrack}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
      >
        {/* The middle line, so silence is still a line. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-line"
        />
        {/* The part that is kept: a tinted window behind its bars. */}
        <div
          aria-hidden="true"
          data-wave-window=""
          className={cx(
            'absolute inset-y-0 border-y-2 border-accent bg-accent-soft/70',
            dragging === 'slide' ? 'cursor-grabbing' : 'cursor-grab',
          )}
          style={{ left: percent(start), width: percent(end - start) }}
        />
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={s.waveformLabel(name)}
          className="pointer-events-none absolute inset-0 block size-full"
        />
        {peaks ? null : (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] text-ink-faint">
            {s.drawing}
          </p>
        )}
        <div
          ref={playhead}
          aria-hidden="true"
          data-wave-playhead=""
          className="pointer-events-none absolute inset-y-0 left-0 z-30 -ml-px w-0.5 bg-ink"
          style={{ visibility: 'hidden' }}
        />
        {handle('start')}
        {handle('end')}
      </div>
      <div aria-hidden="true" className="relative h-7 font-mono text-2xs text-ink-faint tabular">
        {ticks.map((time) => (
          <span
            key={time}
            className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-0.5"
            style={{ left: percent(time) }}
          >
            <span className="h-1.5 w-px bg-line-strong" />
            {formatDuration(time)}
          </span>
        ))}
      </div>
    </div>
  );
}
