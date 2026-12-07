'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Point, Size } from '@/engines/page-marks';
import { cx } from '@/lib/cx';
import { Artwork } from './Artwork';
import {
  draftBox,
  draftInk,
  draftSegment,
  drawingOf,
  inkSteps,
  snapEnd,
  type Draft,
  type InkSample,
  type Kind,
  type Measure,
  type Primitive,
} from './logic';
import type { Options } from './options';

/*
 * The sheet laid over the page while a tool other than Select is in hand. It
 * takes every press, so a line can cross an edit that is already there without
 * picking it up, and text can be typed on top of a cover, and it shows the
 * edit as it is being made. Pointer Events with
 * capture: a mouse, a finger and a pen all draw, and a drag that leaves the
 * page keeps going.
 */

type Stroke = { pointer: number; from: Point; pressed: Point; samples: InkSample[] };

/** A pointer that moved less than this (in CSS pixels) tapped; it did not drag. */
const TAP_SLOP = 4;

const fraction = (value: number) => Math.min(1, Math.max(0, value));

export function DrawLayer({
  kind,
  options,
  shown,
  measure,
  onDone,
  onTap,
}: {
  kind: Kind;
  options: Options;
  shown: Size;
  measure: Measure;
  onDone: (draft: Draft) => void;
  /** With the text tool the sheet takes taps, not drags: this is where one landed. */
  onTap: (at: Point) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const stroke = useRef<Stroke | null>(null);
  const [preview, setPreview] = useState<Primitive[]>([]);

  function pointOf(event: { clientX: number; clientY: number }): Point {
    const rect = layer.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: fraction((event.clientX - rect.left) / rect.width),
      y: fraction((event.clientY - rect.top) / rect.height),
    };
  }

  /** The edit the drag so far would make, ending at `to`. */
  function draftAt(active: Stroke, to: Point, straight: boolean): Draft | null {
    if (kind === 'text') return null;
    if (kind === 'ink') return draftInk(active.samples, shown, options);
    if (kind === 'line' || kind === 'arrow') {
      const end = straight ? snapEnd(active.from, to, shown) : to;
      return draftSegment(kind, active.from, end, shown, options);
    }
    return draftBox(kind, active.from, to, options);
  }

  function show(active: Stroke, to: Point, straight: boolean) {
    if (kind === 'text') return;
    if (kind === 'ink') {
      // While the pen is down the raw line is shown; it is smoothed once, when the pen lifts.
      const points = active.samples.map((sample) => ({
        x: sample.x * shown.width,
        y: sample.y * shown.height,
      }));
      setPreview([
        {
          type: 'path',
          steps: inkSteps(points),
          fill: null,
          stroke: options.penColor,
          strokeWidth: options.penWidth,
          opacity: 1,
          multiply: false,
        },
      ]);
      return;
    }
    const draft = draftAt(active, to, straight);
    setPreview(draft ? drawingOf(draft, shown, measure) : []);
  }

  function end() {
    stroke.current = null;
    setPreview([]);
  }

  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (stroke.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // A drag draws, so it must not also scroll; a tap that places text leaves scrolling alone.
    if (kind !== 'text') event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; the drag still works.
    }
    const at = pointOf(event);
    const active = {
      pointer: event.pointerId,
      from: at,
      pressed: { x: event.clientX, y: event.clientY },
      samples: [{ ...at, time: event.timeStamp }],
    };
    stroke.current = active;
    show(active, at, event.shiftKey);
  }

  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const active = stroke.current;
    if (!active || active.pointer !== event.pointerId) return;
    if (kind === 'ink') {
      const native = event.nativeEvent;
      // Every position the device reported since the last frame, not only the last one.
      const events = native.getCoalescedEvents?.() ?? [];
      for (const each of events.length > 0 ? events : [native]) {
        active.samples.push({ ...pointOf(each), time: each.timeStamp });
      }
    }
    show(active, pointOf(event), event.shiftKey);
  }

  function up(event: ReactPointerEvent<HTMLDivElement>) {
    const active = stroke.current;
    if (!active || active.pointer !== event.pointerId) return;
    // A press the system took away keeps a line as far as it got, and makes no box.
    const cancelled = event.type !== 'pointerup';
    if (kind === 'text') {
      const still =
        Math.hypot(event.clientX - active.pressed.x, event.clientY - active.pressed.y) < TAP_SLOP;
      end();
      if (!cancelled && still) onTap(pointOf(event));
      return;
    }
    const draft =
      cancelled && kind !== 'ink' ? null : draftAt(active, pointOf(event), event.shiftKey);
    end();
    if (draft) onDone(draft);
  }

  // Escape lets go of an edit that is still being dragged out.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && stroke.current) end();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      ref={layer}
      data-draw-layer={kind}
      // For a pointer only: "Add to page" makes the same edits from the keyboard.
      aria-hidden="true"
      className={cx(
        'absolute inset-px overflow-hidden',
        kind === 'text' ? 'cursor-text touch-pan-x touch-pan-y' : 'cursor-crosshair touch-none',
      )}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
    >
      <Artwork items={preview} view={{ x: 0, y: 0, width: shown.width, height: shown.height }} />
    </div>
  );
}
