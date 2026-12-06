import type { FileOfferSource } from '@/lib/file-entry';

/**
 * What the page's file listener hands to the file layer.
 *
 * The listener is on every page and has to stay tiny, so it only captures:
 * a drop's files must be read out of the event before it ends, and a file
 * picker or the clipboard must be opened while the click is still a click.
 * Everything else (folders, routing, the launcher) is code that loads on
 * demand and collects what was captured from here. In memory only.
 */
export type Incoming = {
  files?: File[];
  /** A drop's entries, for reading folders. Same order as its items. */
  entries?: (FileSystemEntry | null)[];
  text?: string;
  /** The clipboard, read at the click of a Paste button. Nothing when the browser refused. */
  clipboard?: Promise<ClipboardItems | null | undefined>;
  source: FileOfferSource;
  /** Open the launcher even on a page whose tool could take the files. */
  find?: boolean;
  /** The files answer a tool page's request to choose them again. */
  forTool?: boolean;
  from?: { toolId: string; title: string };
};

const waiting: Incoming[] = [];
let wake: (() => void) | null = null;

export function give(incoming: Incoming): void {
  waiting.push(incoming);
  wake?.();
}

/** Everything given since the last call. */
export function collect(): Incoming[] {
  return waiting.splice(0);
}

/** Sets the function called when something is given. One listener: the file layer. */
export function onGiven(listener: (() => void) | null): void {
  wake = listener;
}
