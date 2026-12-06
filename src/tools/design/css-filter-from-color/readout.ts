import type { Readout, Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { FilterChain, Solution } from './logic';
import { s } from './strings';

/*
 * What the page shows of a solution. Kept apart from the search so the page
 * itself loads none of the solver or the color parser: those run in the worker.
 */

/** A solution and the colors it is about, as the worker hands it back. */
export type Found = {
  target: string;
  solution: Solution;
  /** What the chain turns black into, as hex. */
  produced: string;
};

function percent(value: number): string {
  return `${Number((value * 100).toFixed(1))}%`;
}

export function chainCss(chain: FilterChain, fromAnyColor: boolean): string {
  const parts = [
    ...(fromAnyColor ? ['brightness(0)'] : []),
    code`invert(${percent(chain.invert)})`,
    code`sepia(${percent(chain.sepia)})`,
    code`saturate(${percent(chain.saturate)})`,
    code`hue-rotate(${Number(chain.hueRotate.toFixed(1))}deg)`,
    code`brightness(${percent(chain.brightness)})`,
    code`contrast(${percent(chain.contrast)})`,
  ];
  return parts.join(' ');
}

/** 100 minus the OKLab difference (times 100), never below 0. */
export function accuracy(difference: number): number {
  return Math.max(0, Math.round((100 - difference) * 10) / 10);
}

export function verdict(difference: number): { tone: Tone; text: string } {
  if (difference < 1) return { tone: 'ok', text: s.exact };
  if (difference < 2.5) return { tone: 'ok', text: s.veryClose };
  if (difference < 5) return { tone: 'warn', text: s.close };
  return { tone: 'danger', text: s.off };
}

export function filterReadout(
  { target, solution, produced }: Found,
  fromAnyColor: boolean,
): Readout {
  const score = accuracy(solution.deltaE);
  const judged = verdict(solution.deltaE);
  return {
    summary: { tone: judged.tone, text: s.summary(target, String(score)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.accuracy, value: `${score}%`, hint: judged.text },
          { label: s.difference, value: solution.deltaE.toFixed(2), hint: s.differenceHint },
          { label: s.produces, value: produced },
        ],
      },
      {
        kind: 'code',
        title: s.cssTitle,
        text: filterDeclaration(solution, fromAnyColor),
        wrap: true,
      },
      ...(solution.deltaE >= 2.5
        ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.tryAgain }]
        : []),
      { kind: 'note', tone: 'info', text: fromAnyColor ? s.anyColorNote : s.blackNote },
    ],
  };
}

export function filterDeclaration(solution: Solution, fromAnyColor: boolean): string {
  return code`filter: ${chainCss(solution.chain, fromAnyColor)};`;
}
