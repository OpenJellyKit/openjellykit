import type { Readout } from '@/lib/readout';
import { display, evaluate, type Context } from './evaluate';
import type { Inputs } from './options';
import { s } from './strings';

export { combinations, display, evaluate, factorial, modulo, permutations } from './evaluate';

function contextOf(inputs: Inputs): Context {
  return {
    angle: inputs.angle,
    registers: { a: inputs.a, b: inputs.b, c: inputs.c, m: inputs.m },
  };
}

/** The value of the form's expression, or null when it is empty or cannot be read. */
export function tryResult(inputs: Inputs): number | null {
  if (inputs.expression.trim() === '') return null;
  try {
    return evaluate(inputs.expression, contextOf(inputs));
  } catch {
    return null;
  }
}

/**
 * A result as a register keeps it: 15 significant digits, more than are shown
 * but without the binary noise that would make 0.1 + 0.2 read back as
 * 0.30000000000000004 in the memory field.
 */
export function storable(value: number): number {
  return Number.isFinite(value) ? Number(value.toPrecision(15)) : 0;
}

/** Memory M after adding (sign 1) or subtracting (sign −1) a result. */
export function accumulate(memory: number, result: number, sign: 1 | -1): number {
  return storable((Number.isFinite(memory) ? memory : 0) + sign * result);
}

export function calculate(inputs: Inputs): Readout {
  if (inputs.expression.trim() === '') {
    return { sections: [{ kind: 'note', tone: 'info', text: s.empty }] };
  }
  const value = evaluate(inputs.expression, contextOf(inputs));
  const shown = display(value);
  return {
    sections: [
      { kind: 'stats', stats: [{ label: s.result, value: shown }] },
      {
        kind: 'rows',
        rows: [
          { label: s.result, value: shown, mono: true, copy: true },
          { label: s.angleRow, value: inputs.angle === 'deg' ? s.degrees : s.radians },
          { label: s.memoryRow('A'), value: display(inputs.a), mono: true },
          { label: s.memoryRow('B'), value: display(inputs.b), mono: true },
          { label: s.memoryRow('C'), value: display(inputs.c), mono: true },
          { label: s.memoryRow('M'), value: display(inputs.m), mono: true },
        ],
      },
      { kind: 'note', tone: 'neutral', text: s.precisionNote },
    ],
  };
}
