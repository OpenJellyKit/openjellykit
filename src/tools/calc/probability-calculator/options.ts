import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** A distribution over 100,000 trials is summed in a few milliseconds. */
export const MAX_TRIALS = 100_000;

const events = { when: (v: Record<string, unknown>) => v.mode === 'events' };
const binomial = { when: (v: Record<string, unknown>) => v.mode === 'binomial' };

export const fields = {
  mode: field.segmented(s.mode, { events: s.modeEvents, binomial: s.modeBinomial }, 'events'),
  pA: field.number(s.pA, 0.5, { min: 0, max: 1, step: 0.01, help: s.probabilityHelp, ...events }),
  pB: field.number(s.pB, 0.3, { min: 0, max: 1, step: 0.01, ...events }),
  relation: field.select(
    s.relation,
    { independent: s.independent, exclusive: s.exclusive, dependent: s.dependent },
    'independent',
    events,
  ),
  pBgivenA: field.number(s.pBgivenA, 0.4, {
    min: 0,
    max: 1,
    step: 0.01,
    help: s.pBgivenAHelp,
    when: (v) => v.mode === 'events' && v.relation === 'dependent',
  }),
  trials: field.number(s.trials, 10, {
    min: 1,
    max: MAX_TRIALS,
    step: 1,
    help: s.trialsHelp(MAX_TRIALS.toLocaleString('en-US')),
    ...binomial,
  }),
  p: field.number(s.p, 0.5, { min: 0, max: 1, step: 0.01, help: s.probabilityHelp, ...binomial }),
  k: field.number(s.k, 5, { min: 0, max: MAX_TRIALS, step: 1, ...binomial }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
