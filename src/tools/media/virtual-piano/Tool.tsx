'use client';

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { cx } from '@/lib/cx';
import { ToolError } from '@/lib/errors';
import { Button, ErrorNotice, FieldsForm, Notice, Pane, ToolLayout, useFieldValues } from '@/ui';
import { canPlay, createPianoAudio, type PianoAudio } from './audio';
import {
  EMPTY_KEYBOARD,
  OCTAVE_DOWN,
  OCTAVE_UP,
  SHOWN_SEMITONES,
  capForMidi,
  keyboardLayout,
  lowestC,
  midiForCode,
  noteName,
  pedal,
  press,
  release,
  releaseAll,
  type Change,
  type KeyboardState,
} from './logic';
import { fields } from './options';
import { s } from './strings';

function label(midi: number): string {
  const { pitch, octave } = noteName(midi);
  return s.noteLabel(pitch, octave);
}

const OCTAVES = ['1', '2', '3', '4', '5', '6'] as const;

export default function VirtualPiano() {
  const { values, set } = useFieldValues(fields);
  const [keyboard, setKeyboard] = useState<KeyboardState>(EMPTY_KEYBOARD);
  const [error, setError] = useState<unknown>(null);
  const state = useRef<KeyboardState>(EMPTY_KEYBOARD);
  const audio = useRef<PianoAudio | null>(null);
  /** Which note each computer key or pointer started, so letting go stops that note even after an octave change. */
  const byCode = useRef(new Map<string, number>());
  const byPointer = useRef(new Map<number, number>());
  const spaceDown = useRef(false);

  const lowest = lowestC(Number(values.octave));
  const keys = keyboardLayout(lowest);
  const whiteCount = keys.filter((key) => !key.black).length;

  function ensureAudio(): PianoAudio | null {
    if (!audio.current) {
      if (!canPlay()) {
        setError(new ToolError(s.noAudio));
        return null;
      }
      audio.current = createPianoAudio(values.volume / 100);
    }
    audio.current?.wake();
    return audio.current;
  }

  function apply(next: { state: KeyboardState; changes: Change[] }) {
    state.current = next.state;
    setKeyboard(next.state);
    const output = next.changes.some((change) => change.kind === 'start')
      ? ensureAudio()
      : audio.current;
    if (!output) return;
    for (const change of next.changes) {
      if (change.kind === 'start') output.start(change.midi, values.timbre);
      else output.stop(change.midi);
    }
  }

  const { sustain } = values;
  useEffect(() => {
    const next = pedal(state.current, sustain || spaceDown.current);
    state.current = next.state;
    setKeyboard(next.state);
    for (const change of next.changes) audio.current?.stop(change.midi);
  }, [sustain]);

  useEffect(() => {
    audio.current?.setVolume(values.volume / 100);
  }, [values.volume]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== 'hidden') return;
      const next = releaseAll(state.current);
      state.current = next.state;
      setKeyboard(next.state);
      for (const change of next.changes) audio.current?.stop(change.midi);
      byCode.current.clear();
      byPointer.current.clear();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      audio.current?.close();
      audio.current = null;
    };
  }, []);

  function shiftOctave(by: number) {
    const index = OCTAVES.indexOf(values.octave) + by;
    const next = OCTAVES[index];
    if (next) set('octave', next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!spaceDown.current) {
        spaceDown.current = true;
        ensureAudio();
        apply(pedal(state.current, true));
      }
      return;
    }
    if (event.code === OCTAVE_DOWN || event.code === OCTAVE_UP) {
      event.preventDefault();
      if (!event.repeat) shiftOctave(event.code === OCTAVE_UP ? 1 : -1);
      return;
    }
    const midi = midiForCode(event.code, lowest);
    if (midi === null) return;
    event.preventDefault();
    if (event.repeat || byCode.current.has(event.code)) return;
    byCode.current.set(event.code, midi);
    apply(press(state.current, midi));
  }

  function onKeyUp(event: KeyboardEvent<HTMLDivElement>) {
    if (event.code === 'Space') {
      spaceDown.current = false;
      apply(pedal(state.current, values.sustain));
      return;
    }
    const midi = byCode.current.get(event.code);
    if (midi === undefined) return;
    byCode.current.delete(event.code);
    apply(release(state.current, midi));
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    // Keys let go while the keyboard was not listening would otherwise ring for ever.
    let next: KeyboardState = state.current;
    const changes: Change[] = [];
    for (const midi of byCode.current.values()) {
      const step = release(next, midi);
      next = step.state;
      changes.push(...step.changes);
    }
    byCode.current.clear();
    if (spaceDown.current) {
      spaceDown.current = false;
      const step = pedal(next, values.sustain);
      next = step.state;
      changes.push(...step.changes);
    }
    apply({ state: next, changes });
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>, midi: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    byPointer.current.set(event.pointerId, midi);
    apply(press(state.current, midi));
  }

  function onPointerEnd(event: PointerEvent<HTMLButtonElement>) {
    audio.current?.wake();
    const midi = byPointer.current.get(event.pointerId);
    if (midi === undefined) return;
    byPointer.current.delete(event.pointerId);
    apply(release(state.current, midi));
  }

  function stopAll() {
    byCode.current.clear();
    byPointer.current.clear();
    apply(releaseAll(state.current, values.sustain));
  }

  const high = lowest + SHOWN_SEMITONES - 1;
  const sounding = new Set(keyboard.sounding);
  const status =
    keyboard.sounding.length > 0
      ? s.playing(keyboard.sounding.map(label).join(', '))
      : keyboard.pedal
        ? s.sustained
        : s.silent;

  return (
    <ToolLayout>
      <Pane title={s.controls}>
        <div className="flex flex-col gap-4">
          <div
            role="group"
            tabIndex={0}
            aria-label={s.keyboardLabel(label(lowest), label(high))}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onBlur={onBlur}
            className="rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <div className="relative h-44 w-full touch-none select-none sm:h-52">
              {/* The labels sit beside the buttons, not inside them, so each key's
                  accessible name is just its note. */}
              <div className="flex h-full w-full">
                {keys
                  .filter((key) => !key.black)
                  .map((key) => {
                    const cap = values.labels ? capForMidi(key.midi, lowest) : null;
                    const on = sounding.has(key.midi);
                    return (
                      <div key={key.midi} className="relative min-w-0 flex-1">
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={label(key.midi)}
                          aria-pressed={on}
                          onPointerDown={(event) => onPointerDown(event, key.midi)}
                          onPointerUp={onPointerEnd}
                          onPointerCancel={onPointerEnd}
                          onContextMenu={(event) => event.preventDefault()}
                          className={cx(
                            'absolute inset-0 rounded-b-md border border-line-strong transition-colors duration-75',
                            on ? 'bg-accent-soft' : 'bg-white',
                          )}
                        />
                        <div
                          aria-hidden="true"
                          className={cx(
                            'pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center gap-1 font-mono text-xs',
                            on ? 'text-ink' : 'text-black',
                          )}
                        >
                          {cap ? <span>{cap}</span> : null}
                          {key.midi % 12 === 0 ? (
                            <span className="opacity-60">{label(key.midi)}</span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
              </div>
              {keys
                .filter((key) => key.black)
                .map((key) => {
                  const width = 60 / whiteCount;
                  const cap = values.labels ? capForMidi(key.midi, lowest) : null;
                  const on = sounding.has(key.midi);
                  return (
                    <div
                      key={key.midi}
                      className="absolute top-0 z-10 h-[60%]"
                      style={{
                        left: `${((key.whiteIndex + 1) / whiteCount) * 100 - width / 2}%`,
                        width: `${width}%`,
                      }}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={label(key.midi)}
                        aria-pressed={on}
                        onPointerDown={(event) => onPointerDown(event, key.midi)}
                        onPointerUp={onPointerEnd}
                        onPointerCancel={onPointerEnd}
                        onContextMenu={(event) => event.preventDefault()}
                        className={cx(
                          'absolute inset-0 rounded-b-md transition-colors duration-75',
                          on ? 'bg-accent' : 'bg-black',
                        )}
                      />
                      {cap ? (
                        <span
                          aria-hidden="true"
                          className={cx(
                            'pointer-events-none absolute inset-x-0 bottom-2 text-center font-mono text-xs',
                            on ? 'text-on-accent' : 'text-white',
                          )}
                        >
                          {cap}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
            </div>
          </div>
          <p className="text-sm text-ink-soft">{s.keyHelp}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => shiftOctave(-1)}
              disabled={values.octave === OCTAVES[0]}
            >
              {s.octaveDown}
            </Button>
            <Button
              size="sm"
              onClick={() => shiftOctave(1)}
              disabled={values.octave === OCTAVES[OCTAVES.length - 1]}
            >
              {s.octaveUp}
            </Button>
            <Button size="sm" onClick={stopAll}>
              {s.stopAll}
            </Button>
          </div>
          <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          {error ? <ErrorNotice error={error} /> : null}
          <Notice role="status">{status}</Notice>
        </div>
      </Pane>
    </ToolLayout>
  );
}
