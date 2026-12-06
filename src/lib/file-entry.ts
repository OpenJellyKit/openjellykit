/**
 * How any part of the site hands files (or text) to the file launcher.
 *
 * The launcher is site chrome and loads on demand; tools, shells and the kit
 * may not import it. They announce an offer on `window` instead, and the
 * small listener every page carries picks it up. An offer holds references to
 * the person's files in memory and nothing else: it is never serialised.
 */

export type FileOfferSource =
  /** Dropped on the page, or on a tool's own drop area that could not take it. */
  | 'drop'
  | 'folder'
  | 'paste'
  | 'picker'
  | 'shortcut'
  /** The output of a tool, offered to the next one. */
  | 'chain';

export type FileOffer = {
  files: readonly File[];
  /** Pasted text, when that is what was offered. */
  text?: string;
  source: FileOfferSource;
  /** The tool the offer comes from, so it is not suggested for its own files. */
  from?: { toolId: string; title: string };
  /** Open the launcher even on a page that could take the files itself. */
  find?: boolean;
};

export const FILE_OFFER_EVENT = 'site:file-offer';

/** Offers files to the launcher. Does nothing outside a browser. */
export function offerFiles(offer: FileOffer): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<FileOffer>(FILE_OFFER_EVENT, { detail: offer }));
}
