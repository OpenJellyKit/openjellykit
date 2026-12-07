'use client';

import { askWorker, clearSavedStatuses } from './offline-client';

export type SavedPage = { path: string; title: string };

/** Lists every page currently saved for offline use by the service worker. */
export function listSavedPages(): Promise<SavedPage[]> {
  return askWorker<{ pages: SavedPage[] }>({ type: 'list' }, { installWaitMs: 5000 }).then(
    (reply) => reply?.pages ?? [],
  );
}

/** Removes every saved copy. */
export async function forgetSavedPages(): Promise<void> {
  await askWorker({ type: 'forget' });
  clearSavedStatuses();
}
