import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Group, Options, System } from './options';
import { s } from './strings';

/**
 * One model links every system through the length of the shoe's last (its inner mould):
 *
 * - UK sizes step by a barleycorn (⅓ inch): adult size = 3 × last in inches − 25, and the
 *   children's scale starts 13 sizes lower (child size = 3 × last − 12).
 * - EU (Paris point, ⅔ cm): size = 1.5 × last in cm.
 * - JP and Mondopoint give the foot length itself.
 * - The last is taken as 1 cm longer than the foot, a typical toe allowance.
 * - US men's sizes are UK + 1, women's UK + 2; US children's sizes are UK children's + ½,
 *   with the big kids scale (1Y…) continuing after 13½C.
 *
 * Real charts differ between brands by up to a size; the page says so.
 */
export const ALLOWANCE_CM = 1;
const CM_PER_IN = 2.54;

/** Foot lengths, in cm, each chart is meant for. */
export const RANGE: Record<Group, [number, number]> = {
  men: [20.5, 35],
  women: [20.5, 33],
  kids: [9.5, 26],
};

const US_OFFSET: Record<Exclude<Group, 'kids'>, number> = { men: 1, women: 2 };

/** UK adult size for a foot length in cm (may be fractional or negative). */
export function ukAdult(footCm: number): number {
  return (3 * (footCm + ALLOWANCE_CM)) / CM_PER_IN - 25;
}

function footFromUkAdult(uk: number): number {
  return ((uk + 25) / 3) * CM_PER_IN - ALLOWANCE_CM;
}

export function eu(footCm: number): number {
  return 1.5 * (footCm + ALLOWANCE_CM);
}

/** The foot length, in cm, that a size in a system stands for. */
export function footLength(system: System, size: number, group: Group, bigKids = false): number {
  switch (system) {
    case 'jp':
      return size;
    case 'inches':
      return size * CM_PER_IN;
    case 'eu':
      return size / 1.5 - ALLOWANCE_CM;
    case 'uk':
      return footFromUkAdult(group === 'kids' && !bigKids ? size - 13 : size);
    case 'us':
      if (group === 'kids') return footFromUkAdult(bigKids ? size - 0.5 : size - 13.5);
      return footFromUkAdult(size - US_OFFSET[group]);
  }
}

/** Sizes are sold in halves. */
export const half = (value: number) => Math.round(value * 2) / 2;

const n = (value: number) => formatNumber(value, 1);

export type Sizes = {
  footCm: number;
  us: number;
  uk: number;
  eu: number;
};

export function sizesFor(footCm: number, group: Group): Sizes {
  const uk = ukAdult(footCm);
  return {
    footCm,
    uk: group === 'kids' ? uk + 13 : uk,
    us: group === 'kids' ? uk + 13.5 : uk + US_OFFSET[group],
    eu: eu(footCm),
  };
}

/** US size as sold: kids sizes run 0C to 13½C, then 1Y upward. */
export function showUs(value: number, group: Group): string {
  const rounded = half(value);
  if (group !== 'kids') return n(rounded);
  return rounded >= 14 ? s.youth(n(rounded - 13)) : s.child(n(rounded));
}

/** UK size as sold: kids sizes run to 13½, then the adult numbers start again at 1. */
export function showUk(value: number, group: Group): string {
  const rounded = half(value);
  if (group !== 'kids') return n(rounded);
  return rounded >= 14 ? s.ukBig(n(rounded - 13)) : n(rounded);
}

const US_LABEL: Record<Group, string> = { men: s.usMen, women: s.usWomen, kids: s.usKids };
const CHART_TITLE: Record<Group, string> = {
  men: s.chartMen,
  women: s.chartWomen,
  kids: s.chartKids,
};
const SYSTEM_LABEL: Record<System, string> = {
  us: s.us,
  uk: s.uk,
  eu: s.eu,
  jp: s.jpLabel,
  inches: s.footIn,
};

/** US sizes listed in the chart for each group, on the scale `footLength` reads. */
function chartRows(group: Group): { size: number; bigKids: boolean }[] {
  if (group === 'men') return range(5, 15).map((size) => ({ size, bigKids: false }));
  if (group === 'women') return range(4, 13).map((size) => ({ size, bigKids: false }));
  return [
    ...range(4, 13).map((size) => ({ size, bigKids: false })),
    ...range(1, 7).map((size) => ({ size, bigKids: true })),
  ];
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export function convertShoe(options: Options): Sizes {
  if (!Number.isFinite(options.size)) throw new ToolError(s.enterSize);
  const bigKids = options.group === 'kids' && options.bigKids;
  const foot = footLength(options.system, options.size, options.group, bigKids);
  const [low, high] = RANGE[options.group];
  if (!(foot >= low - 1e-9 && foot <= high + 1e-9)) {
    throw new ToolError(s.outOfRange(n(low), n(high)));
  }
  return sizesFor(foot, options.group);
}

function inputLabel(options: Options): string {
  if (options.system === 'us') {
    const bigKids = options.group === 'kids' && options.bigKids;
    const size =
      options.group === 'kids'
        ? bigKids
          ? s.youth(n(options.size))
          : s.child(n(options.size))
        : n(options.size);
    return s.systemSize(US_LABEL[options.group], size);
  }
  if (options.system === 'uk' && options.group === 'kids' && options.bigKids) {
    return s.systemSize(s.uk, s.ukBig(n(options.size)));
  }
  return s.systemSize(SYSTEM_LABEL[options.system], n(options.size));
}

export function shoeReadout(options: Options): Readout {
  const sizes = convertShoe(options);
  const group = options.group;
  const foot = sizes.footCm;
  return {
    summary: { tone: 'ok', text: s.summary(inputLabel(options), n(half(foot))) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: US_LABEL[group], value: showUs(sizes.us, group) },
          { label: s.ukLabel, value: showUk(sizes.uk, group) },
          { label: s.euLabel, value: n(half(sizes.eu)) },
          { label: s.jpLabel, value: n(half(foot)) },
        ],
      },
      {
        kind: 'table',
        columns: [s.columnSystem, s.columnSize, s.columnExact],
        rows: [
          [US_LABEL[group], showUs(sizes.us, group), formatNumber(sizes.us, 2)],
          [s.ukLabel, showUk(sizes.uk, group), formatNumber(sizes.uk, 2)],
          [s.euLabel, n(half(sizes.eu)), formatNumber(sizes.eu, 2)],
          [s.jpLabel, n(half(foot)), formatNumber(foot, 2)],
          [s.mondopoint, formatNumber(Math.round(foot * 10), 0), formatNumber(foot * 10, 1)],
          [s.footIn, formatNumber(foot / CM_PER_IN, 2), formatNumber(foot / CM_PER_IN, 3)],
        ],
        numeric: [2],
      },
      {
        kind: 'table',
        title: CHART_TITLE[group],
        columns: [s.columnUs, s.columnUk, s.columnEu, s.columnCm],
        rows: chartRows(group).map((row) => {
          const length = footLength('us', row.size, group, row.bigKids);
          const at = sizesFor(length, group);
          return [showUs(at.us, group), showUk(at.uk, group), n(half(at.eu)), n(half(length))];
        }),
        numeric: [2, 3],
      },
      { kind: 'note', tone: 'info', text: s.approxNote },
    ],
  };
}
