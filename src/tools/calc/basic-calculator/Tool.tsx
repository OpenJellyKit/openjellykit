'use client';

import { Delete, ReceiptText, Trash2 } from 'lucide-react';
import { useEffect, useReducer, useRef, type MouseEvent } from 'react';
import { cx } from '@/lib/cx';
import { Button, CopyButton, EmptyState, IconButton, Pane, ToolLayout } from '@/ui';
import {
  display,
  formatNumber,
  initialState,
  keyFromKeyboard,
  plainValue,
  press,
  type CalcEvent,
  type CalcState,
  type Key,
  type Operator,
  type TapeLine,
} from './logic';
import { s } from './strings';

/*
 * A keypad, a display and a tape do not fit any shell, so the tool is composed from the kit.
 * Every sum lives in React state only: nothing is stored or sent anywhere.
 */

const DISPLAY_ID = 'basic-calculator-display';
const NBSP = String.fromCharCode(0xa0);

const SYMBOLS: Record<Operator, string> = {
  add: s.plusSign,
  subtract: s.minusSign,
  multiply: s.timesSign,
  divide: s.divideSign,
};

type Tone = 'memory' | 'function' | 'operator' | 'digit' | 'equals';

type PadKey = { key: Key; label: string; name: string; tone: Tone };

const digit = (d: string): PadKey => ({
  key: { type: 'digit', digit: d },
  label: d,
  name: s.digit(d),
  tone: 'digit',
});

const operator = (op: Operator, name: string): PadKey => ({
  key: { type: 'operator', operator: op },
  label: SYMBOLS[op],
  name,
  tone: 'operator',
});

const PAD: readonly PadKey[] = [
  { key: { type: 'memoryClear' }, label: s.memoryClearSign, name: s.memoryClear, tone: 'memory' },
  {
    key: { type: 'memoryRecall' },
    label: s.memoryRecallSign,
    name: s.memoryRecall,
    tone: 'memory',
  },
  { key: { type: 'memoryAdd' }, label: s.memoryAddSign, name: s.memoryAdd, tone: 'memory' },
  {
    key: { type: 'memorySubtract' },
    label: s.memorySubtractSign,
    name: s.memorySubtract,
    tone: 'memory',
  },
  { key: { type: 'clearAll' }, label: s.clearAllSign, name: s.clearAll, tone: 'function' },
  { key: { type: 'clearEntry' }, label: s.clearEntrySign, name: s.clearEntry, tone: 'function' },
  { key: { type: 'percent' }, label: s.percentSign, name: s.percent, tone: 'function' },
  operator('divide', s.dividedBy),
  digit('7'),
  digit('8'),
  digit('9'),
  operator('multiply', s.times),
  digit('4'),
  digit('5'),
  digit('6'),
  operator('subtract', s.minus),
  digit('1'),
  digit('2'),
  digit('3'),
  operator('add', s.plus),
  { key: { type: 'negate' }, label: s.signChangeSign, name: s.signChange, tone: 'function' },
  digit('0'),
  { key: { type: 'point' }, label: s.pointSign, name: s.point, tone: 'digit' },
  { key: { type: 'equals' }, label: s.equalsSign, name: s.equals, tone: 'equals' },
];

const TONES: Record<Tone, string> = {
  memory: 'text-base text-ink-soft',
  function: 'text-lg',
  operator: 'text-2xl text-accent-text',
  digit: 'text-2xl',
  equals: 'text-2xl',
};

function lineText(line: TapeLine): string {
  return s.tapeLine(line.left, SYMBOLS[line.operator], line.right, line.result);
}

function said(event: CalcEvent): string {
  switch (event.kind) {
    case 'result':
      return s.saidResult(event.value);
    case 'fault':
      return event.fault === 'divideByZero' ? s.divideByZero : s.tooLarge;
    case 'memory':
      return event.value === null ? s.saidMemoryCleared : s.saidMemory(event.value);
    case 'cleared':
      return s.saidCleared;
  }
}

/** Keys typed into a form control, or that activate a focused button or link, are not ours. */
function belongsElsewhere(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest('input, textarea, select, [role="dialog"]')) {
    return true;
  }
  const activates = event.key === 'Enter' || event.key === ' ';
  return activates && target.closest('button, a, summary, [role="button"]') !== null;
}

/** Keeps a mouse or finger from moving focus onto a key, so Enter keeps meaning equals. */
function keepFocus(event: MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
}

type Counted = { state: CalcState; presses: number };

function step({ state, presses }: Counted, key: Key): Counted {
  return { state: press(state, key), presses: presses + 1 };
}

export default function BasicCalculator() {
  const [{ state, presses }, dispatch] = useReducer(step, { state: initialState, presses: 0 });
  const tapeEnd = useRef<HTMLOListElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (belongsElsewhere(event)) return;
      const key = keyFromKeyboard(event.key);
      if (!key) return;
      event.preventDefault();
      // A held key auto-repeats; only typing and deleting digits should, as a key on a keypad
      // does not repeat =, %, the sign or a clear.
      if (event.repeat && key.type !== 'digit' && key.type !== 'backspace') return;
      dispatch(key);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const lines = state.tape;

  useEffect(() => {
    const list = tapeEnd.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lines]);

  const fault = state.fault ? (state.fault === 'divideByZero' ? s.divideByZero : s.tooLarge) : null;
  const shown = display(state);
  const pendingText = state.pending
    ? s.pending(formatNumber(state.pending.left), SYMBOLS[state.pending.operator])
    : '';
  const tapeText = () => lines.map(lineText).join('\n');

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Pane title={s.calculator}>
          <div className="rounded-md border border-line bg-sunken px-3 py-2">
            <div className="flex min-h-5 items-center justify-between gap-3 text-sm text-ink-soft">
              <span className="font-mono tabular">
                {state.memory !== null ? s.memoryShown(formatNumber(state.memory)) : s.memoryEmpty}
              </span>
              <span className="truncate font-mono tabular">{pendingText}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <p
                id={DISPLAY_ID}
                className={cx(
                  'min-w-0 flex-1 text-right font-mono font-medium break-all tabular',
                  fault ? 'text-lg text-danger' : 'text-4xl text-ink',
                )}
              >
                {fault ?? shown}
              </p>
            </div>
            <div className="mt-1 flex justify-end gap-1">
              <IconButton
                label={s.backspace}
                icon={<Delete aria-hidden="true" />}
                onMouseDown={keepFocus}
                onClick={() => dispatch({ type: 'backspace' })}
              />
              {fault ? null : <CopyButton text={plainValue(state)} what={s.copyResult} />}
            </div>
          </div>

          <div role="group" aria-label={s.keypad} className="mt-3 grid grid-cols-4 gap-2">
            {PAD.map((pad) => (
              <Button
                key={pad.name}
                variant={pad.tone === 'equals' ? 'primary' : 'secondary'}
                aria-label={pad.name}
                title={pad.name}
                onMouseDown={keepFocus}
                onClick={() => dispatch(pad.key)}
                className={cx('min-h-14 touch-manipulation px-1 font-mono', TONES[pad.tone])}
              >
                {pad.label}
              </Button>
            ))}
          </div>

          <details className="mt-3 text-sm text-ink-soft">
            <summary className="cursor-pointer text-ink">{s.keyboardTitle}</summary>
            <p className="mt-1">{s.keyboardHelp}</p>
          </details>
        </Pane>

        <Pane
          title={s.tape}
          actions={
            <div className="flex items-center gap-1">
              <CopyButton text={tapeText} label={s.copyTape} disabled={lines.length === 0} />
              <IconButton
                label={s.clearTape}
                icon={<Trash2 aria-hidden="true" />}
                disabled={lines.length === 0}
                onClick={() => dispatch({ type: 'clearTape' })}
              />
            </div>
          }
        >
          {lines.length === 0 ? (
            <EmptyState icon={<ReceiptText aria-hidden="true" />} title={s.tapeEmptyTitle}>
              {s.tapeEmpty}
            </EmptyState>
          ) : (
            <ol
              ref={tapeEnd}
              aria-label={s.tape}
              className="flex max-h-96 scrollbar-slim flex-col gap-1 overflow-y-auto"
            >
              {lines.map((line, index) => (
                <li
                  key={index}
                  className="border-b border-line py-1 text-right font-mono text-sm break-all text-ink tabular last:border-b-0"
                >
                  {lineText(line)}
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-xs text-ink-faint">{s.tapeNote}</p>
        </Pane>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {state.event ? said(state.event) : ''}
        {/* A space that comes and goes makes a repeated message, such as the same result, heard again. */}
        {presses % 2 === 1 ? NBSP : ''}
      </p>
    </ToolLayout>
  );
}
