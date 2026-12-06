/**
 * Putting files into the tool on the page, whatever that tool is built from.
 *
 * In order of preference: the tool's own file targets (every Dropzone and
 * every shell's file input registers one), then a plain file input of the
 * tool's own, then, for a tool that declares text files and shows a text
 * field, the file's text. Returns what was taken and what was left, so the
 * caller can say so and keep the rest ready.
 */
import { MAX_WHOLE_TEXT_BYTES } from '@/lib/file-detect';
import { currentFileTargets, currentTextTargets } from '@/lib/file-targets';
import { matchesAccept } from '@/lib/files';
import { shareOut } from '@/lib/handoff';

export type ToolOnPage = {
  id: string;
  title: string;
  /** The tool's meta.ts declares file kinds, so the page offers it for drops. */
  takesFiles: boolean;
  section: HTMLElement;
};

/** The tool the current page hosts, read from the page itself. */
export function toolOnPage(): ToolOnPage | null {
  const section = document.querySelector<HTMLElement>('section[data-tool]');
  const id = section?.dataset.tool;
  if (!section || !id) return null;
  return {
    id,
    title: section.getAttribute('aria-label') ?? id,
    takesFiles: section.hasAttribute('data-drop-label'),
    section,
  };
}

/**
 * Waits for the page's tool to have loaded and rendered, so its inputs exist
 * and its targets are registered. Null when the page hosts no tool, when the
 * tool is not the one at this address (the page is mid-navigation and never
 * settles), or when it fails to load.
 */
export async function toolReady(timeoutMs = 20_000): Promise<ToolOnPage | null> {
  const started = Date.now();
  for (;;) {
    const page = toolOnPage();
    const here = page !== null && location.pathname === `/${page.id}/`;
    if (here && page.section.querySelector('[data-tool-ready]')) {
      await targetsRegistered(page.id);
      return page;
    }
    if (here && page.section.querySelector('[data-tool-error]')) return null;
    const waited = Date.now() - started;
    // A page with no tool on it is known at once; a tool's code may take a while.
    if (waited > (here ? timeoutMs : 1500)) return null;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

/**
 * A tool registers its targets in an effect, a moment after it first renders.
 * Waits for one to appear; a tool that has none (a plain file input of its
 * own) is given up on after a short while and reached the other ways.
 */
async function targetsRegistered(toolId: string, patienceMs = 400): Promise<void> {
  const any = () =>
    currentFileTargets().some((target) => target.toolId === toolId) ||
    currentTextTargets().some((target) => target.toolId === toolId);
  for (let waited = 0; waited < patienceMs && !any(); waited += 20) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export type Delivered = {
  taken: File[];
  left: File[];
  /** The tool takes such files, only not at the moment (it is mid-run). Nothing was taken. */
  paused?: boolean;
};

function intoFileInput(section: HTMLElement, files: readonly File[]): Delivered | null {
  const input = section.querySelector<HTMLInputElement>('input[type="file"]:not(:disabled)');
  if (!input || typeof DataTransfer !== 'function') return null;
  const accept = input.accept ? input.accept.split(',') : [];
  const fitting = files.filter((file) => matchesAccept(file, accept));
  const chosen = input.multiple ? fitting : fitting.slice(0, 1);
  if (chosen.length === 0) return null;
  const transfer = new DataTransfer();
  for (const file of chosen) transfer.items.add(file);
  // What choosing the files in the picker would have done, event included.
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return { taken: chosen, left: files.filter((file) => !chosen.includes(file)) };
}

/**
 * Gives files to the tool on the page. `pasted` leaves out targets that asked
 * not to receive pasted files.
 */
export async function deliverFiles(
  page: ToolOnPage,
  files: readonly File[],
  options: { pasted?: boolean } = {},
): Promise<Delivered> {
  if (files.length === 0) return { taken: [], left: [] };
  const all = currentFileTargets().filter(
    (target) => target.toolId === page.id && (!options.pasted || target.paste),
  );
  const targets = all.filter((target) => !target.paused);
  // Every place this tool takes files is closed for now, and some of these
  // would have fitted: they are not refused, they wait.
  if (targets.length === 0 && shareOut(files, all).taken.some((share) => share.length > 0)) {
    return { taken: [], left: [...files], paused: true };
  }
  if (targets.length > 0) {
    const shares = shareOut(files, targets);
    shares.taken.forEach((share, index) => {
      if (share.length > 0) targets[index]?.takeFiles(share);
    });
    return { taken: shares.taken.flat(), left: shares.left };
  }

  const viaInput = intoFileInput(page.section, files);
  if (viaInput) return viaInput;

  const reader = currentTextTargets().find(
    (target) => target.toolId === page.id && target.accept !== undefined,
  );
  if (reader?.accept) {
    const accept = reader.accept;
    const file = files.find(
      (candidate) => matchesAccept(candidate, accept) && candidate.size <= MAX_WHOLE_TEXT_BYTES,
    );
    if (file) {
      try {
        reader.takeText(await file.text());
        return { taken: [file], left: files.filter((other) => other !== file) };
      } catch {
        // Unreadable: it stays with the files that were not taken.
      }
    }
  }
  return { taken: [], left: [...files] };
}

/** Sets a text control's value the way typing would, so the tool's own handler runs. */
function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const prototype =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}

/**
 * Gives text to the tool on the page: to its text target, or failing that to
 * the first text field it shows. False when the tool has nowhere to put it.
 */
export function deliverText(page: ToolOnPage, text: string): boolean {
  const target = currentTextTargets().find((candidate) => candidate.toolId === page.id);
  if (target) {
    target.takeText(text);
    return true;
  }
  const field = page.section.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    'textarea:not(:disabled):not([readonly]), input[type="text"]:not(:disabled):not([readonly]), input:not([type]):not(:disabled):not([readonly])',
  );
  if (!field) return false;
  const limit = field.maxLength > 0 ? field.maxLength : Infinity;
  typeInto(field, text.length > limit ? text.slice(0, limit) : text);
  return true;
}
