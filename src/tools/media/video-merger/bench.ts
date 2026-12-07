/*
 * The workbench (Workbench.tsx): the list of clips, the summary, the join and its result, with
 * the engine that does the work. It is fetched when someone first reaches for the tool, not when
 * the page opens, so the page starts light. Kept here so the page can ask whether it has arrived.
 */

import { lazyLib } from '@/lib/lazy';
import type * as workbench from './Workbench';

export type Bench = typeof workbench;

const load = lazyLib(() => import('./Workbench'));
let ready: Bench | null = null;

/** The workbench if it has arrived, without asking for it. */
export function readyBench(): Bench | null {
  return ready;
}

/** Fetches the workbench, once. A failed fetch can be tried again. */
export async function loadBench(): Promise<Bench> {
  ready ??= await load();
  return ready;
}
