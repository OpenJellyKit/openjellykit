import { formatLength, formatNumber, requireNumber, requireRoot } from '@/engines/css-length';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Unit = 'px' | 'rem' | 'em';

/** Most values the list converts at once; the field's length cap keeps it near this anyway. */
export const MAX_LIST = 500;

const TOKEN = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|rem|em)?$/i;

export type Converted = { px: number; rem: number; em: number };

export function convert(value: number, unit: Unit, root: number, parent: number): Converted {
  requireNumber(value);
  requireRoot(root);
  requireRoot(parent);
  const px = unit === 'px' ? value : unit === 'rem' ? value * root : value * parent;
  return { px, rem: px / root, em: px / parent };
}

/** Reads a list of values. Each may carry its own unit; otherwise `unit` applies. */
export function parseList(text: string, unit: Unit): { value: number; unit: Unit }[] {
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > MAX_LIST) throw new ToolError(s.tooMany(MAX_LIST));
  return tokens.map((token) => {
    const match = TOKEN.exec(token);
    const number = match ? Number(match[1]) : Number.NaN;
    if (!match || !Number.isFinite(number)) throw new ToolError(s.notANumber(token));
    const own = match[2]?.toLowerCase() as Unit | undefined;
    return { value: number, unit: own ?? unit };
  });
}

export function convertReadout(inputs: Inputs): Readout {
  const { root, parent } = inputs;
  const main = convert(inputs.value, inputs.from, root, parent);
  const px = formatLength(main.px, 'px');
  const rem = formatLength(main.rem, 'rem');
  const em = formatLength(main.em, 'em');
  const list = parseList(inputs.list, inputs.from).map((item) =>
    convert(item.value, item.unit, root, parent),
  );

  return {
    summary: { tone: 'ok', text: s.summary(px, rem, em) },
    sections: [
      {
        kind: 'rows',
        rows: [
          { label: s.inPixels, value: px, mono: true, copy: true },
          { label: s.inRem, value: rem, mono: true, copy: true },
          { label: s.inEm, value: em, mono: true, copy: true },
        ],
      },
      ...(list.length
        ? [
            {
              kind: 'table' as const,
              title: s.table,
              columns: [s.colPx, s.colRem, s.colEm],
              rows: list.map((item) => [
                formatNumber(item.px),
                formatNumber(item.rem),
                formatNumber(item.em),
              ]),
              numeric: [0, 1, 2],
            },
          ]
        : []),
      ...(root !== parent
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.emNote }]
        : []),
    ],
  };
}
