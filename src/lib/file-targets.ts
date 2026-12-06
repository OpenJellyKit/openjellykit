/**
 * Where a page says "files (or text) given to this page can come to me".
 *
 * A tool's file entry point registers itself here; the site's file layer
 * looks here when a file is dropped or pasted on the page, or handed over
 * from the launcher. The two never import each other: this list is all they
 * share. It holds functions, never files, and lives only as long as the page.
 *
 * Kept tiny on purpose: every tool with a file input carries it.
 */

export type FileTarget = {
  /** Id of the tool route the target belongs to, when it is on a tool page. */
  toolId: string | undefined;
  /** What it takes, as a file input understands it. Empty means any file. */
  accept: readonly string[];
  /** Whether it takes more than one file at a time. */
  multiple: boolean;
  /** Whether files pasted on the page should come here too. */
  paste: boolean;
  /**
   * It takes files, but not at the moment: the tool is mid-run. Listed so the
   * page can say "not right now" instead of "this tool does not take that".
   */
  paused?: boolean;
  takeFiles(files: File[]): void;
};

export type TextTarget = {
  toolId: string | undefined;
  /**
   * The files this tool says it reads, when it reads them as text and has no
   * file input of its own: a file that fits is read and handed over as text.
   */
  accept?: readonly string[];
  takeText(text: string): void;
};

const fileTargets = new Set<FileTarget>();
const textTargets = new Set<TextTarget>();
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

function register<T>(set: Set<T>, target: T): () => void {
  set.add(target);
  changed();
  return () => {
    set.delete(target);
  };
}

/** Adds a target; the returned function removes it. */
export function registerFileTarget(target: FileTarget): () => void {
  return register(fileTargets, target);
}

export function registerTextTarget(target: TextTarget): () => void {
  return register(textTargets, target);
}

/** Targets in the order they registered, which is the order they appear on the page. */
export function currentFileTargets(): FileTarget[] {
  return [...fileTargets];
}

export function currentTextTargets(): TextTarget[] {
  return [...textTargets];
}

/** Calls `listener` whenever a target registers. Returns the function that stops it. */
export function onTargetRegistered(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
