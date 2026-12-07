'use client';

import { useEffect, useRef } from 'react';
import type { Mark } from '@/engines/page-marks';
import { code } from '@/lib/strings';
import {
  LINE_HEIGHT,
  MOST_TEXT,
  pathData,
  TEXT_PAD,
  type Face,
  type Primitive,
  type TextNote,
} from './logic';
import { s } from './strings';

/*
 * What an edit looks like on the page: the list `drawingOf` made, painted as
 * SVG in the page's own points. The saved file is written from the same list,
 * so nothing here decides where anything goes.
 */

/** The faces a browser has for the three standard PDF fonts, closest in width first. */
const FAMILIES: Record<Face, string> = {
  sans: code`Helvetica, Arial, "Liberation Sans", sans-serif`,
  serif: code`"Times New Roman", Times, "Liberation Serif", serif`,
  mono: code`"Courier New", Courier, "Liberation Mono", monospace`,
};
/** What a run the standard fonts cannot write is drawn with, here and in the saved picture. */
const DEVICE_FAMILIES: Record<Face, string> = {
  sans: code`sans-serif`,
  serif: code`serif`,
  mono: code`monospace`,
};

/**
 * Paints drawing primitives over `view`, a box of the shown page in points:
 * the edit's own mark, or the whole page. The box is stretched to fill the
 * element, so one point is the same length here as on the page under it.
 */
export function Artwork({ items, view }: { items: readonly Primitive[]; view: Mark }) {
  const blend = items.some((item) => item.type === 'path' && item.multiply);
  const box = [view.x, view.y, Math.max(view.width, 0.01), Math.max(view.height, 0.01)].join(' ');
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={box}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 block size-full overflow-visible"
      // A highlighter darkens the page under it instead of fading it, here as in the file.
      style={blend ? { mixBlendMode: 'multiply' } : undefined}
    >
      {items.map((item, index) => {
        if (item.type === 'path') {
          return (
            <path
              key={index}
              d={pathData(item.steps)}
              fill={item.fill ?? 'none'}
              stroke={item.stroke ?? 'none'}
              strokeWidth={item.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={item.opacity}
            />
          );
        }
        if (item.type !== 'text' || item.text === '') return null;
        // The line is held to the width the PDF font gives it, whatever face this device has.
        const fitted = item.width > 0 && item.text.trim() !== '';
        return (
          <text
            key={index}
            x={item.x}
            y={item.y}
            fontSize={item.size}
            fontFamily={item.drawn === 'font' ? FAMILIES[item.face] : DEVICE_FAMILIES[item.face]}
            fontWeight={item.bold && item.drawn === 'font' ? 700 : 400}
            fill={item.color}
            textLength={fitted ? item.width : undefined}
            lengthAdjust={fitted ? 'spacingAndGlyphs' : undefined}
            style={{ whiteSpace: 'pre', fontKerning: 'none' }}
          >
            {item.text}
          </text>
        );
      })}
    </svg>
  );
}

/** Smaller than this, iOS zooms the page when a field takes focus. */
const FIELD_PIXELS = 16;

/**
 * The words of a text box being typed, in place on the page. It shows the same
 * face, size and colour as the finished text; when typing ends the box is
 * painted from its layout like every other edit.
 */
export function TextField({
  note,
  label,
  scale,
  room,
  onText,
  onDone,
}: {
  note: TextNote;
  label: string;
  /** CSS pixels in one point of the page as it is shown now. */
  scale: number;
  /** How wide the text may run before it wraps, in points. */
  room: number;
  onText: (text: string) => void;
  onDone: (how: 'blur' | 'escape') => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const pixels = note.size * scale;
  // Drawn at 16 px or more and scaled down to size, so a phone does not zoom in on it.
  const drawn = Math.max(FIELD_PIXELS, pixels);
  const shrink = pixels / drawn;

  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.focus({ preventScroll: true });
    element.setSelectionRange(element.value.length, element.value.length);
  }, []);

  // As tall as its lines, so the caret is never out of sight.
  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = code`auto`;
    element.style.height = code`${element.scrollHeight}px`;
  }, [note.text, drawn, room, note.face, note.bold]);

  return (
    <textarea
      ref={field}
      data-text-field=""
      aria-label={s.textField(label)}
      placeholder={s.textPlaceholder}
      value={note.text}
      rows={1}
      maxLength={MOST_TEXT}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      onChange={(event) => onText(event.target.value)}
      onBlur={() => onDone('blur')}
      onKeyDown={(event) => {
        // Keys typed here are text: they must not move, remove or undo anything on the page.
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          onDone('escape');
        }
      }}
      className="pointer-events-auto absolute top-0 left-0 block resize-none overflow-hidden border-0 bg-transparent outline-none placeholder:opacity-50"
      style={{
        width: (room * scale) / shrink,
        transform: code`scale(${shrink})`,
        transformOrigin: code`0 0`,
        padding: code`${(TEXT_PAD.y * scale) / shrink}px ${(TEXT_PAD.x * scale) / shrink}px`,
        fontFamily: FAMILIES[note.face],
        fontSize: drawn,
        fontWeight: note.bold ? 700 : 400,
        lineHeight: LINE_HEIGHT,
        fontKerning: 'none',
        letterSpacing: 0,
        color: note.color,
        caretColor: note.color,
        userSelect: 'text',
        WebkitUserSelect: 'text',
      }}
    />
  );
}
