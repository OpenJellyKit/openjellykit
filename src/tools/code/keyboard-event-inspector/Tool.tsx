'use client';

import { Eraser, Keyboard as KeyboardIcon } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { cx } from '@/lib/cx';
import {
  Card,
  EmptyState,
  FieldsForm,
  IconButton,
  Pane,
  Readout,
  TextInput,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  ARROWS,
  eventReadout,
  KEYBOARD,
  keyboardAlt,
  LOG_LIMIT,
  logRow,
  nextHeld,
  pushLog,
  snapshotOf,
  type KeyCap,
  type KeySnapshot,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** Width of one key unit, in em; a full row is 15 units. */
const UNIT = 2.5;

function Cap({ cap, held, seen }: { cap: KeyCap; held: boolean; seen: boolean }) {
  return (
    <div
      style={{ width: `${cap.width * UNIT}em` }}
      className={cx(
        'relative flex h-10 shrink-0 items-center justify-center rounded-md border px-1 font-mono text-xs',
        held
          ? 'translate-y-px border-ink bg-ink font-semibold text-surface'
          : 'border-line-strong bg-surface text-ink-soft',
      )}
    >
      {cap.label}
      {seen && !held ? (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 size-1.5 rounded-full bg-ink-soft"
        />
      ) : null}
    </div>
  );
}

function Keyboard({ held, seen }: { held: ReadonlySet<string>; seen: ReadonlySet<string> }) {
  return (
    // Focusable so the diagram can be scrolled by keyboard on narrow screens.
    <div
      role="img"
      aria-label={keyboardAlt(held)}
      tabIndex={0}
      className="overflow-x-auto rounded-md pb-1"
    >
      <div className="inline-flex flex-col gap-1 text-[13px]">
        {KEYBOARD.map((row, i) => (
          <div key={i} className="flex gap-1">
            {row.map((cap) => (
              <Cap key={cap.code} cap={cap} held={held.has(cap.code)} seen={seen.has(cap.code)} />
            ))}
          </div>
        ))}
        <div className="flex gap-1 pt-1">
          {ARROWS.map((cap) => (
            <Cap key={cap.code} cap={cap} held={held.has(cap.code)} seen={seen.has(cap.code)} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function KeyboardEventInspector() {
  const { values, set } = useFieldValues(fields);
  const [log, setLog] = useState<KeySnapshot[]>([]);
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());

  function record(event: KeyboardEvent<HTMLInputElement>) {
    const snap = snapshotOf(event.nativeEvent);
    // Tab must keep moving focus, or keyboard users could not leave the box.
    if (snap.key !== 'Tab') event.preventDefault();
    setHeld((current) => nextHeld(current, snap));
    if (snap.code)
      setSeen((current) => (current.has(snap.code) ? current : new Set(current).add(snap.code)));
    if (snap.type === 'keyup' && !values.includeKeyup) return;
    setLog((current) => pushLog(current, snap));
  }

  const last = log[0];
  const readout = useMemo(() => (last ? eventReadout(last) : null), [last]);

  return (
    <ToolLayout>
      <Card className="flex flex-col gap-3 py-3">
        <TextInput
          label={s.captureLabel}
          value=""
          onChange={() => undefined}
          onKeyDown={record}
          onKeyUp={record}
          onBlur={() => setHeld(new Set())}
          placeholder={s.capturePlaceholder}
          hint={s.captureHint}
          autoComplete="off"
          mono
        />
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.lastEvent}>
          {readout ? (
            <Readout data={readout} />
          ) : (
            <EmptyState icon={<KeyboardIcon aria-hidden="true" />} title={s.nothingYet}>
              {s.nothingYetHint}
            </EmptyState>
          )}
        </Pane>
        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.keyboard} footer={s.legend}>
            <Keyboard held={held} seen={seen} />
            <p className="mt-2 text-xs text-ink-faint">{s.keyboardNote}</p>
          </Pane>
          <Pane
            title={s.log}
            footer={s.logLimit(LOG_LIMIT)}
            actions={
              <IconButton
                label={s.clearLog}
                icon={<Eraser aria-hidden="true" />}
                disabled={log.length === 0}
                onClick={() => {
                  setLog([]);
                  setSeen(new Set());
                }}
              />
            }
          >
            {log.length ? (
              <Readout
                data={{
                  sections: [
                    {
                      kind: 'table',
                      columns: [
                        s.colType,
                        s.colKey,
                        s.colCode,
                        s.colKeyCode,
                        s.colLocation,
                        s.colModifiers,
                      ],
                      rows: log.map(logRow),
                      numeric: [3],
                    },
                  ],
                }}
              />
            ) : (
              <p className="text-sm text-ink-soft">{s.emptyLog}</p>
            )}
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
