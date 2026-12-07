import { storageKey } from '@/lib/storage';

/** Storage key shared across localStorage (permanent) and sessionStorage (auto-dismiss cooldown). */
export const STAR_PROMPT_KEY = storageKey('star-prompt');

/** Delay before showing the prompt after landing, so the first view stays calm. */
export const STAR_PROMPT_DELAY_MS = 5000;

/** Visible, unpaused time before the prompt automatically dismisses itself. */
export const STAR_PROMPT_DURATION_MS = 14000;

export type StarPromptOutcome = 'dismissed' | 'starred' | 'seen';

/**
 * True when the visitor is online and has neither dismissed/starred the prompt
 * permanently nor already seen it auto-dismiss in this browser tab session.
 */
export function canShowStarPrompt(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    if (window.localStorage.getItem(STAR_PROMPT_KEY)) return false;
  } catch {
    // Private browsing or sandboxed iframe — fall through cleanly.
  }
  try {
    if (window.sessionStorage.getItem(STAR_PROMPT_KEY)) return false;
  } catch {
    // Session storage unavailable — fall through cleanly.
  }
  return true;
}

/**
 * Persists the prompt outcome:
 * - `'dismissed'` / `'starred'` → `localStorage` (permanent until local data is erased).
 * - `'seen'` (auto-dismissed) → `sessionStorage` (won't re-appear during this tab session).
 */
export function recordStarPromptOutcome(outcome: StarPromptOutcome): void {
  if (typeof window === 'undefined') return;
  try {
    if (outcome === 'seen') {
      window.sessionStorage.setItem(STAR_PROMPT_KEY, outcome);
    } else {
      window.localStorage.setItem(STAR_PROMPT_KEY, outcome);
    }
  } catch {
    // Storage refused — prompt still closes in memory for this visit.
  }
}
