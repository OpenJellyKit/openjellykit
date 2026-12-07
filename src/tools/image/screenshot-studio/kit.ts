/*
 * The annotation code (annotate.ts), fetched once, when someone first reaches for the studio and
 * not when the page opens. Kept here so the tool can ask whether it has already arrived.
 */

import { lazyLib } from '@/lib/lazy';
import type * as annotate from './annotate';

export type Kit = typeof annotate;

const load = lazyLib(() => import('./annotate'));
let ready: Kit | null = null;

/** The annotation code if it has arrived, without asking for it. */
export function readyKit(): Kit | null {
  return ready;
}

/** Fetches the annotation code, once. A failed fetch can be tried again. */
export async function loadKit(): Promise<Kit> {
  ready ??= await load();
  return ready;
}
