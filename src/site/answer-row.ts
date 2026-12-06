import { cx } from '@/lib/cx';

/*
 * One row of an answer: a tool to open. The tools found for a query and the
 * tools that fit a file are drawn with these same classes, so the site answers
 * in one visual language wherever it is asked: the best three stand out as
 * cards, the one Enter would open is marked, and the rest are a plain list.
 */

export type AnswerRowLevel =
  /** The best answer, marked: what the 1 key opens. */
  | 'first'
  /** One of the best three. */
  | 'top'
  | 'rest';

/** The row itself. `data-active` (the row the arrow keys are on) marks it like the first. */
export function answerRowClass(level: AnswerRowLevel, className?: string): string {
  return cx(
    'flex min-w-0 items-center gap-3 rounded-lg border px-3 transition-[scale,background-color,border-color] duration-(--motion-quick) active:scale-[0.99] data-active:border-accent-line data-active:bg-accent-soft',
    level === 'rest'
      ? 'min-h-11 border-transparent py-1.5 hover:bg-sunken'
      : 'min-h-14 py-2 hover:border-line-strong',
    level === 'first' && 'border-accent-line bg-accent-soft',
    level === 'top' && 'border-line bg-surface',
    className,
  );
}

/** A row's first line: what it does, or what it is called. */
export function answerTitleClass(level: AnswerRowLevel): string {
  return cx(
    'block text-ink',
    level === 'rest' ? 'text-sm font-medium' : 'text-[15px] font-semibold',
  );
}

/** A row's second line. */
export const ANSWER_DETAIL_CLASS = 'block text-[13px] text-ink-soft';

/** The small label above a group of rows. */
export const ANSWER_GROUP_CLASS = 'label-caps px-3 pt-3 pb-1.5';
