import { FILE_KINDS, type FileFamily } from '@/lib/file-kinds';
import { s } from '@/strings/site/files';

/*
 * What a drop target says while a file is held over the window, once it can be
 * told what is being held: "A PDF. Drop it to see what you can do."
 *
 * Before a drop a browser gives a page only the type it guessed for each
 * file, never a name or a byte. That is enough to name the family. Where even
 * that is withheld (a folder, a type the system does not know, some browsers)
 * the page keeps the words it came with, which promise nothing about the kind.
 *
 * Loaded with the file layer, on the first drag: the kind table it reads is not
 * something a page may carry.
 */

const FAMILY_BY_TYPE = new Map<string, FileFamily>();
for (const kind of FILE_KINDS) {
  if (kind.family === 'binary') continue;
  FAMILY_BY_TYPE.set(kind.id, kind.family);
  for (const alias of kind.aliases ?? []) FAMILY_BY_TYPE.set(alias, kind.family);
}

export type DragWords = {
  /** The line that names what is held: "A PDF.", "3 images.", "4 files." */
  kind: string;
  hint: string;
  /** The one family every file belongs to, when there is one. */
  family: FileFamily | null;
};

/**
 * The words for a drag, from the types the browser reports for its files.
 * Null when there is nothing to add to what the page already says: one file of
 * a kind that cannot be told yet.
 */
export function dragWords(types: readonly string[]): DragWords | null {
  if (types.length === 0) return null;
  const families = new Set(types.map((type) => FAMILY_BY_TYPE.get(type.toLowerCase()) ?? null));
  const [only] = families;
  const family = families.size === 1 && only ? only : null;
  if (types.length === 1) {
    return family ? { kind: s.dragOne(family), hint: s.dragHint(1), family } : null;
  }
  return { kind: s.dragMany(types.length, family), hint: s.dragHint(types.length), family };
}

function write(selector: string, text: string | undefined): void {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    // What the page came with is kept, to go back to when the kind cannot be told.
    element.dataset.rest ??= element.textContent ?? '';
    const next = text ?? element.dataset.rest;
    if (element.textContent !== next) element.textContent = next;
  }
}

/** Writes the words into every drop target on the page, and lights the tab of the family held. */
export function showDragWords(words: DragWords | null): void {
  write('[data-drop-kind]', words?.kind);
  write('[data-drop-hint]', words?.hint);
  for (const tab of document.querySelectorAll<HTMLElement>('[data-kind-tab]')) {
    tab.toggleAttribute('data-on', words?.family != null && tab.dataset.kindTab === words.family);
  }
}

/**
 * Keeps the drop targets' words in step with what is being dragged. The page's
 * own listener shows and hides them; this only says what they say. Returns the
 * function that stops it.
 */
export function watchDrags(): () => void {
  const onDragOver = (event: DragEvent) => {
    const items = [...(event.dataTransfer?.items ?? [])].filter((item) => item.kind === 'file');
    showDragWords(dragWords(items.map((item) => item.type)));
  };
  document.addEventListener('dragover', onDragOver);
  return () => document.removeEventListener('dragover', onDragOver);
}
