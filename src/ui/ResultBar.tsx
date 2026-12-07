'use client';

import {
  ArrowRight,
  ChevronDown,
  CircleStop,
  Copy,
  Download,
  Pencil,
  Printer,
  RotateCw,
  Share2,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { canCopyImage, copyImage, copyText } from '@/lib/clipboard';
import { cx } from '@/lib/cx';
import {
  canSaveAs,
  downloadBlob,
  downloadEach,
  downloadText,
  MAX_SEPARATE_DOWNLOADS,
  saveAs,
  setDragDownload,
  zipFiles,
} from '@/lib/download';
import { isAbortError, isToolError } from '@/lib/errors';
import { fileNameOf, mimeFromName, type OutputFile } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import { scrollBehavior } from '@/lib/motion-nav';
import { isAppleTouchDevice, isShortcut, likelyHasKeyboard, shortcutLabel } from '@/lib/platform';
import { isRasterImage, renameFile, splitFileName } from '@/lib/result';
import {
  canShare,
  canShareFiles,
  fileShareData,
  share,
  sharePlan,
  toFile,
  type ShareOutcome,
} from '@/lib/share';
import { byteLength } from '@/lib/text';
import { toolPath } from '@/lib/tool-path';
import { s as actionStrings } from '@/strings/ui/actions';
import { s } from '@/strings/ui/result';
import { Button, buttonClass, IconButton } from './Button';
import { ErrorNotice } from './feedback';
import { useMounted, useStoredState } from './hooks';
import { Spinner } from './primitives';
import { ProgressBar } from './ProgressBar';
import { toast } from './toast';

/**
 * Where a run stands.
 *
 *   working   in progress: a progress bar, and Cancel where Save will be
 *   done      finished
 *   partial   finished, but some inputs failed: Save acts on what was made
 *   stopped   cancelled part-way: what was finished can still be saved
 *   stale     an option or the input changed since: running again comes first
 *   failed    nothing was made: the bar gives way to the error and "Try again"
 */
export type ResultBarStatus = 'working' | 'done' | 'partial' | 'stopped' | 'stale' | 'failed';

/** Another way to save a result: another format of it, mostly. Listed under the caret beside Save. */
export type SaveAlternative = {
  /** The menu entry: "Save as SVG". */
  label: string;
  /** The name it is saved under. If the person renamed the result, the new name with this extension. */
  filename: string;
  /** Makes the file when it is asked for. A string is saved as text. */
  content: () => Blob | string | Promise<Blob | string>;
  /** Type of a text result. Default "text/plain". */
  mime?: string;
  /** What to say if it cannot be made. Default "That could not be saved". */
  failed?: string;
};

/** A tool the result can go to next. Filled in by the tool page; see `ToolRuntime.next`. */
export type NextTool = { id: string; title: string; action: string };

export type ResultBarProps = {
  status: ResultBarStatus;
  /** What was made, in a sentence from the caller's strings table: "2 files done". */
  headline: string;
  /** The rest of that sentence, set apart: "5.2 MB → 3.43 MB, 34% smaller". */
  detail?: string;

  /** The result is one or more files. */
  outputs?: readonly OutputFile[];
  /** The result is text. `copyLabel` names the copy button for screen readers: "Copy result". */
  text?: { value: string; filename: string; mime?: string; copyLabel?: string };
  /**
   * The result is a picture that is drawn on demand, such as a canvas.
   * `version` is anything that changes whenever the picture does. Give it and
   * the bar makes the file ahead of the tap, which is what lets Safari open
   * the share sheet: it gives up on a tap that waits for a picture to be
   * encoded. Share is disabled for the moment that takes.
   */
  image?: { filename: string; blob: () => Blob | Promise<Blob>; version?: string | number };
  /** The result is a set of figures: copied and shared as a plain-text summary. */
  readout?: { summary: string | (() => string) };

  /** Other ways to save the result, under the caret beside Save. */
  alternatives?: readonly SaveAlternative[];
  /** Shows "Print". Print the page from it: `window.print()`. */
  onPrint?: () => void;
  /** Text of that button when "Print" says too little: "Print or save as PDF". */
  printLabel?: string;
  /**
   * Called once Save has handed the result itself to the browser as a
   * download: the moment an editor can stop warning about unsaved work.
   * Not called for another format from the menu, nor for Share.
   */
  onSaved?: () => void;

  /** Name of the archive when there are several files. Default "files.zip". */
  zipName?: string;
  /**
   * The files are already listed with a save button each, above the bar or in
   * `children`. The bar then shows a single file's name as text instead of as
   * a second button that saves it.
   */
  listed?: boolean;

  /** While working: 0 to 1, or null when unknown. */
  progress?: number | null;
  /** While working: what is happening, "Page 12 of 40". */
  progressLabel?: string;
  onCancel?: () => void;

  /** After a failure: whatever was thrown. */
  error?: unknown;
  /** Runs the tool again. Shown once there is a result, and as "Try again" after a failure. */
  onRunAgain?: () => void;
  /** Text of that button: "Merge PDFs again". */
  runAgainLabel?: string;
  /** The keys that run the tool, for that button's tooltip: what `useRunShortcut` returns. */
  runShortcut?: string | null;
  /** While stale: why. Default "Made with your earlier settings." */
  staleNote?: string;
  /** While partial: takes the person to what went wrong. */
  onShowProblem?: () => void;

  /** Tools this result can go to. The row is absent while this is. */
  next?: readonly NextTool[];
  /** Called when a next tool is chosen, before the link is followed. */
  onNext?: (tool: NextTool, event: MouseEvent<HTMLAnchorElement>) => void;

  /**
   * Move keyboard focus to Cancel when work starts. Pass true when the control
   * that started the run had focus and is about to go away.
   */
  takeFocus?: boolean;
  /**
   * The run this bar reports finished before the bar was on the page, because
   * its code was still on the way. Showing it then counts as the end of the
   * run: a phone scrolls to it, and focus goes to the headline if `takeFocus`
   * is set. `LazyResultBar` passes this; nothing else needs to.
   */
  finishedBeforeMount?: boolean;
  /** Accessible name of the bar. Default "Result". */
  label?: string;
  /** Make the bar a landmark region rather than a group. */
  region?: boolean;
  /** Per-file rows, shown between the headline and the actions. */
  children?: ReactNode;
  className?: string;
};

const NO_OUTPUTS: readonly OutputFile[] = [];

/** Touch targets: 44 px on a touch screen and on a narrow one, whatever the drawn size. */
const TOUCH = 'max-sm:size-11 pointer-coarse:size-11';

/**
 * Why a save or a copy failed, where the tool said so in words written for the
 * person (a browser whose fingerprinting protection alters the pixels, say).
 * Anything else gets the bar's own words.
 */
function plainReason(error: unknown): string | null {
  return isToolError(error) ? error.message : null;
}

type ZipCacheEntry = {
  of: readonly OutputFile[];
  controller: AbortController;
  making: Promise<Blob>;
  made?: Blob;
};

function releaseZip(ref: { current: ZipCacheEntry | null }): void {
  const current = ref.current;
  if (!current) return;
  ref.current = null;
  current.controller.abort();
}

function sameOutputs(a: readonly OutputFile[], b: readonly OutputFile[]): boolean {
  return (
    a.length === b.length &&
    a.every((file, index) => file.blob === b[index]?.blob && file.name === b[index]?.name)
  );
}

/** Focus is nowhere: the element that had it has been taken off the page. */
function focusIsLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/** Only Chromium on desktop acts on a file dragged out of a page; it alone reports its brands. */
function canDragOut(): boolean {
  const data = (
    navigator as { userAgentData?: { mobile?: boolean; brands?: readonly { brand: string }[] } }
  ).userAgentData;
  return Boolean(data && !data.mobile && data.brands?.some((entry) => entry.brand === 'Chromium'));
}

/**
 * On a phone, brings a finished result into view when it landed off screen:
 * once, with the bar's top a third of the way down. Never on a wide screen.
 */
function reveal(node: HTMLElement | null) {
  if (!node || !window.matchMedia('(max-width: 767px)').matches) return;
  const box = node.getBoundingClientRect();
  if (box.top >= 0 && box.bottom <= window.innerHeight) return;
  window.scrollTo({
    top: Math.max(0, window.scrollY + box.top - window.innerHeight / 3),
    behavior: scrollBehavior(),
  });
}

/**
 * The tick that says a run finished. It draws itself once, as the kit's
 * `DrawnCheck` does (docs/SHELLS.md, "Motion"): in CSS, so it is still where
 * motion is off.
 */
function Tick() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 text-ok">
      <circle cx="10" cy="10" r="10" fill="currentColor" opacity="0.16" />
      <path
        d="M5.8 10.4l2.8 2.8 5.6-5.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className="animate-draw [stroke-dasharray:1]"
      />
    </svg>
  );
}

/** The caret beside Save: a menu of the other ways to save. */
function SaveMenu({
  items,
  variant,
  disabled,
}: {
  items: readonly { key: string; label: string; onSelect: () => void }[];
  variant: 'primary' | 'secondary';
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function onPointerDown(event: PointerEvent) {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const entries = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const at = entries.indexOf(document.activeElement as HTMLElement);
    let to: number | null = null;
    if (event.key === 'ArrowDown') to = (at + 1) % entries.length;
    else if (event.key === 'ArrowUp') to = (at - 1 + entries.length) % entries.length;
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = entries.length - 1;
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') setOpen(false);
    if (to !== null) {
      event.preventDefault();
      entries[to]?.focus();
    }
  }

  return (
    <span ref={wrap} className="relative flex">
      <button
        ref={trigger}
        type="button"
        aria-label={s.moreSaving}
        title={s.moreSaving}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={buttonClass(
          variant,
          'lg',
          cx(
            'w-11 rounded-l-none px-0! max-sm:h-12',
            variant === 'primary' ? 'border-l border-on-accent/30' : 'border-l-0',
          ),
        )}
      >
        <ChevronDown aria-hidden="true" className="size-4" />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={s.moreSaving}
          onKeyDown={onMenuKeyDown}
          // It opens from the button that called it, and is simply gone when closed.
          className="absolute top-full right-0 z-20 mt-1 flex min-w-44 origin-top-right animate-pop-in flex-col rounded-md border border-line-strong bg-surface p-1 shadow-pop"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close(true);
                item.onSelect();
              }}
              className="flex h-9 items-center rounded-sm px-3 text-left text-sm whitespace-nowrap text-ink hover:bg-sunken focus-visible:bg-sunken max-sm:h-11 pointer-coarse:h-11"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

/** The name being edited. Enter or leaving the field keeps it, Escape does not. */
function RenameForm({
  name,
  onDone,
  onCancel,
}: {
  name: string;
  onDone: (typed: string) => void;
  onCancel: () => void;
}) {
  const { stem, extension } = splitFileName(name);
  const [value, setValue] = useState(stem);
  const field = useRef<HTMLInputElement>(null);
  // Enter is followed by a blur as the form goes away: only the first counts.
  const settled = useRef(false);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  function settle(action: () => void) {
    if (settled.current) return;
    settled.current = true;
    action();
  }

  return (
    <form
      className="mt-1.5 flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        settle(() => onDone(value));
      }}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-sm">
        <input
          ref={field}
          aria-label={s.fileName}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => settle(() => onDone(value))}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            settle(onCancel);
          }}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          // 16 px on phones: iOS zooms the page into any smaller field.
          className="h-9 min-w-0 flex-1 rounded-md border border-field bg-surface px-2.5 text-base text-ink max-sm:h-11 sm:text-sm pointer-coarse:h-11"
        />
        {extension ? (
          <span className="shrink-0 font-mono text-xs text-ink-faint">{extension}</span>
        ) : null}
      </span>
      <Button type="submit" size="md" className="max-sm:h-11 pointer-coarse:h-11">
        {s.renameDone}
      </Button>
    </form>
  );
}

/**
 * The one place a tool's result is stated and leaves the page: what was made,
 * then Save, Copy and Share, then where it can go next. The same component
 * for one file, several files, a picture, text and figures, so the same words
 * are in the same place in every tool.
 *
 * Nothing here uploads. Save writes a download, Copy uses the clipboard, and
 * Share hands the files themselves to the device's share sheet. Share is only
 * shown where the browser says it can share this result.
 *
 * Render nothing until there is a run to speak of; the bar has no empty state.
 */
export function ResultBar({
  status,
  headline,
  detail,
  outputs = NO_OUTPUTS,
  text,
  image,
  readout,
  alternatives,
  onPrint,
  printLabel,
  onSaved,
  zipName = 'files.zip',
  listed = false,
  progress = null,
  progressLabel,
  onCancel,
  error,
  onRunAgain,
  runAgainLabel,
  runShortcut,
  staleNote,
  onShowProblem,
  next,
  onNext,
  takeFocus = false,
  finishedBeforeMount = false,
  label = s.title,
  region = false,
  children,
  className,
}: ResultBarProps) {
  const mounted = useMounted();
  const [noteSeen, setNoteSeen] = useStoredState<boolean>('result.share-note-seen', false);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [zipWaiting, setZipWaiting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [renamed, setRenamed] = useState<{ from: string; to: string } | null>(null);
  // The picture as a file, made ahead of the tap. A null blob: it could not be made.
  const [prepared, setPrepared] = useState<{
    version: string | number;
    blob: Blob | null;
  } | null>(null);

  // The caller builds the list afresh on every render; keep one while it says the same.
  const [files, setFiles] = useState(outputs);
  if (!sameOutputs(files, outputs)) setFiles(outputs);

  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const before = useRef<ResultBarStatus | null>(null);
  const wantsFocus = useRef(false);
  const backToPencil = useRef(false);
  const releaseDrag = useRef<(() => void) | null>(null);
  // A share sheet is open: a second press would be refused by the browser and reported as a failure.
  const sharing = useRef(false);
  const zip = useRef<ZipCacheEntry | null>(null);

  const working = status === 'working';
  const stale = status === 'stale';
  const single = files.length === 1 ? files[0] : undefined;
  const several = files.length > 1;

  const original = text
    ? text.filename
    : image
      ? image.filename
      : single
        ? fileNameOf(single.name)
        : several
          ? zipName
          : '';
  const name = renamed?.from === original ? renamed.to : original;

  const textValue = text?.value;
  const textBytes = useMemo(
    () => (textValue === undefined ? 0 : byteLength(textValue)),
    [textValue],
  );
  const totalBytes = useMemo(() => files.reduce((sum, file) => sum + file.blob.size, 0), [files]);
  const size = text
    ? formatBytes(textBytes)
    : single
      ? formatBytes(single.blob.size)
      : several
        ? s.zipContents(files.length, formatBytes(totalBytes))
        : '';

  // What the share sheet would be handed, with the single file under its current name.
  const shareable = useMemo(
    () =>
      files.map((file) =>
        files.length === 1
          ? new File([file.blob], name, { type: file.blob.type || mimeFromName(name) })
          : toFile(file),
      ),
    [files, name],
  );
  const asText = Boolean(text || readout);
  const asImage = Boolean(image);
  const failed = status === 'failed';
  const shareKind = useMemo<'text' | 'image' | 'files' | 'zip' | null>(() => {
    if (!mounted || working || failed) return null;
    if (asText) return canShare() ? 'text' : null;
    if (asImage) {
      const standIn = new File([], name, { type: mimeFromName(name) });
      return canShareFiles([standIn]) ? 'image' : null;
    }
    return sharePlan(shareable, name);
  }, [mounted, working, failed, asText, asImage, name, shareable]);

  const canCopy =
    Boolean(text) ||
    (mounted &&
      canCopyImage() &&
      (Boolean(image) || (single !== undefined && isRasterImage(single))));
  const canSave = Boolean(text || image) || files.length > 0;
  const draggable = mounted && single !== undefined && !editing && canDragOut();

  // On an iPhone or iPad a download opens the file in the tab, over the tool.
  // The share sheet saves to Files and sends to apps, so there the one button
  // opens it; a plain download stays under the caret.
  const shareFirst =
    mounted &&
    (shareKind === 'files' || shareKind === 'zip' || shareKind === 'image') &&
    isAppleTouchDevice();
  const keys = mounted && likelyHasKeyboard();

  const imageVersion = image?.version;
  const prepares = shareKind === 'image' && imageVersion !== undefined;
  const imageReady = !prepares || (prepared !== null && prepared.version === imageVersion);
  const encode = useEffectEvent(async () => {
    if (!image) throw new Error('no image');
    return image.blob();
  });
  useEffect(() => {
    if (!prepares || imageVersion === undefined) return;
    let current = true;
    // A slider being dragged repaints many times a second: wait for it to rest.
    const timer = window.setTimeout(() => {
      encode().then(
        (blob) => {
          if (current) setPrepared({ version: imageVersion, blob });
        },
        () => {
          if (current) setPrepared({ version: imageVersion, blob: null });
        },
      );
    }, 180);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [prepares, imageVersion]);

  useEffect(() => {
    const was = before.current;
    before.current = status;
    if (was === status) return;
    if (status === 'working') {
      if (wantsFocus.current || takeFocus) main.current?.focus({ preventScroll: true });
      wantsFocus.current = false;
      return;
    }
    if (status === 'failed') {
      // Cancel went away with the bar: the keyboard is put on the way out
      // rather than left on the page itself.
      if (was === 'working' && focusIsLost()) retry.current?.focus();
      return;
    }
    if (was === null) {
      if (!finishedBeforeMount) return;
      if (takeFocus) heading.current?.focus({ preventScroll: true });
    } else if (was !== 'working') {
      return;
    } else if (document.activeElement === main.current) {
      // A run has just finished. Focus only follows it if it never left the
      // spot where Run, then Cancel, then Save sit.
      heading.current?.focus({ preventScroll: true });
    }
    reveal(root.current);
  }, [status, takeFocus, finishedBeforeMount]);

  useEffect(() => {
    if (editing || !backToPencil.current) return;
    backToPencil.current = false;
    pencil.current?.focus();
  }, [editing]);

  useEffect(
    () => () => {
      releaseDrag.current?.();
      releaseZip(zip);
    },
    [],
  );

  // Release any cached ZIP (and abort in-flight packing) as soon as a new run
  // begins, the run fails, outputs drop to <= 1 file, or the output list changes.
  useEffect(() => {
    if (working || status === 'failed' || files.length <= 1 || zip.current?.of !== files) {
      releaseZip(zip);
    }
  }, [working, status, files]);

  // The ZIP an iPhone will be handed is packed ahead of the tap, for the same
  // reason the picture is.
  const packAhead = useEffectEvent(() => {
    archive().catch(() => undefined);
  });
  useEffect(() => {
    if (shareFirst && shareKind === 'zip') packAhead();
  }, [shareFirst, shareKind, files]);

  // Ctrl or Command with S saves the result, from anywhere on the page, for
  // as long as there is one. With several bars on a page, the one holding the
  // focus answers, or else the first.
  const savesByKey = canSave && !working && status !== 'failed';
  const onSaveKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (!isShortcut(event, 's') || event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    const scope = target?.closest(
      'dialog, [role="dialog"], [role="alertdialog"], [role="menu"], [contenteditable]:not([contenteditable="false"])',
    );
    if (scope && !root.current?.contains(scope)) return;
    const bars = [...document.querySelectorAll('[data-result-bar][data-saves]')];
    const mine = bars.find((bar) => bar.contains(document.activeElement)) ?? bars[0];
    if (mine !== root.current) return;
    event.preventDefault();
    if (event.repeat || editing || busy !== null || (shareFirst && !imageReady)) return;
    if (shareFirst) void saveOrShare();
    else void save();
  });
  useEffect(() => {
    if (!savesByKey) return;
    const listener = (event: globalThis.KeyboardEvent) => onSaveKey(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [savesByKey]);

  /** One archive per set of files, however many times Save and Share ask for it. */
  function archive(): Promise<Blob> {
    if (zip.current?.of !== files) {
      releaseZip(zip);
      const controller = new AbortController();
      const entry: ZipCacheEntry = {
        of: files,
        controller,
        making: zipFiles([...files], { signal: controller.signal }),
      };
      entry.making.then(
        (blob) => {
          if (zip.current === entry) entry.made = blob;
        },
        () => {
          if (zip.current === entry) zip.current = null;
        },
      );
      zip.current = entry;
    }
    return zip.current.making;
  }

  async function save() {
    try {
      if (text) downloadText(text.value, name, text.mime);
      else if (image) downloadBlob(await image.blob(), name);
      else if (single) downloadBlob(single.blob, name);
      else if (several) {
        setBusy('save');
        downloadBlob(await archive(), name);
      }
      onSaved?.();
    } catch (error) {
      if (isAbortError(error)) return;
      toast(plainReason(error) ?? (several ? s.zipFailed : s.saveFailed), { tone: 'danger' });
    } finally {
      setBusy(null);
    }
  }

  /** The name another format is saved under: the result's current name, that format's extension. */
  function alternativeName(alternative: SaveAlternative): string {
    if (name === original) return alternative.filename;
    return `${splitFileName(name).stem}${splitFileName(alternative.filename).extension}`;
  }

  async function saveAlternative(alternative: SaveAlternative) {
    try {
      const made = await alternative.content();
      if (typeof made === 'string') {
        downloadText(made, alternativeName(alternative), alternative.mime);
      } else downloadBlob(made, alternativeName(alternative));
    } catch (error) {
      toast(plainReason(error) ?? alternative.failed ?? s.saveFailed, { tone: 'danger' });
    }
  }

  /** The share sheet first; if it cannot be opened at all, the plain download. */
  async function saveOrShare() {
    if (sharing.current) return;
    sharing.current = true;
    try {
      const outcome = await shareOnce(true);
      if (outcome === 'unsupported' || outcome === 'failed') await save();
    } finally {
      sharing.current = false;
    }
  }

  async function saveWithDialog() {
    setBusy('save');
    const outcome = await saveAs(name, archive);
    setBusy(null);
    if (outcome === 'failed') toast(s.saveFailed, { tone: 'danger' });
  }

  function copy() {
    if (text || readout) {
      const value = text
        ? text.value
        : typeof readout?.summary === 'function'
          ? readout.summary()
          : (readout?.summary ?? '');
      void copyText(value).then((ok) =>
        toast(ok ? actionStrings.copied : actionStrings.copyBlocked, {
          tone: ok ? 'ok' : 'danger',
        }),
      );
      return;
    }
    const source = image ? image.blob : single?.blob;
    if (!source) return;
    // Kept, so a picture that could not be made is not blamed on the clipboard.
    let failure: unknown = null;
    const picture = async () => {
      try {
        return await (typeof source === 'function' ? source() : source);
      } catch (error) {
        failure = error;
        throw error;
      }
    };
    // Called before anything is awaited: Safari only copies in the turn of the tap.
    void copyImage(picture).then((ok) =>
      toast(ok ? s.imageCopied : (plainReason(failure) ?? actionStrings.copyBlocked), {
        tone: ok ? 'ok' : 'danger',
      }),
    );
  }

  async function shareIt() {
    if (sharing.current) return;
    sharing.current = true;
    try {
      await shareOnce();
    } finally {
      sharing.current = false;
    }
  }

  const asPicture = (blob: Blob) =>
    fileShareData([new File([blob], name, { type: blob.type || mimeFromName(name) })]);
  const asArchive = (blob: Blob) =>
    fileShareData([new File([blob], name, { type: 'application/zip' })]);

  /**
   * What the share sheet is handed, if it is all there already. Then nothing
   * is awaited between the tap and the sheet, which is what Safari asks for.
   */
  function readyToShare(): ShareData | null {
    if (text) return { text: text.value };
    if (readout) {
      return { text: typeof readout.summary === 'function' ? readout.summary() : readout.summary };
    }
    if (image) {
      const made = prepared && prepared.version === image.version ? prepared.blob : null;
      return made ? asPicture(made) : null;
    }
    if (shareKind === 'zip') {
      const made = zip.current?.of === files ? zip.current.made : undefined;
      return made ? asArchive(made) : null;
    }
    return fileShareData(shareable);
  }

  /** `quiet`: the caller has a fallback, so a share that fails is not reported here. */
  async function shareOnce(quiet = false): Promise<ShareOutcome> {
    let data: ShareData | null;
    let packedNow = false;
    try {
      data = readyToShare();
      if (!data && image) data = asPicture(await image.blob());
      else if (!data) {
        // An archive made now may take longer than the browser lets a tap stand for.
        setBusy('share');
        data = asArchive(await archive());
        packedNow = true;
      }
    } catch (error) {
      setBusy(null);
      if (isAbortError(error)) return 'dismissed';
      toast(plainReason(error) ?? (shareKind === 'zip' ? s.zipFailed : s.shareFailed), {
        tone: 'danger',
      });
      return 'dismissed';
    }
    const outcome = await share(data);
    setBusy(null);
    setZipWaiting(false);
    if (outcome === 'shared') setNoteSeen(true);
    else if (outcome === 'blocked' && packedNow) setZipWaiting(true);
    else if (outcome === 'blocked' || (outcome !== 'dismissed' && !quiet)) {
      toast(s.shareFailed, { tone: 'danger' });
    }
    return outcome;
  }

  function runAgain() {
    wantsFocus.current = true;
    onRunAgain?.();
  }

  function onDragStart(event: DragEvent<HTMLElement>) {
    if (!single) return;
    releaseDrag.current?.();
    releaseDrag.current = setDragDownload(event.dataTransfer, single.blob, name);
  }

  function onDragEnd() {
    // The other app reads the file after the drop: give it time before the address goes.
    const release = releaseDrag.current;
    releaseDrag.current = null;
    if (release) window.setTimeout(release, 30_000);
  }

  if (status === 'failed') {
    return (
      <ErrorNotice
        error={error}
        className={className}
        actions={
          onRunAgain ? (
            <Button
              ref={retry}
              size="md"
              icon={<RotateCw aria-hidden="true" />}
              className="max-sm:h-11 pointer-coarse:h-11"
              onClick={runAgain}
            >
              {s.tryAgain}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const offerEach = several && files.length <= MAX_SEPARATE_DOWNLOADS;
  const offerSaveAs = several && mounted && canSaveAs();
  const copyOnly = !canSave && Boolean(readout);
  const menu = working
    ? []
    : [
        ...(shareFirst
          ? [{ key: 'download', label: s.downloadInstead, onSelect: () => void save() }]
          : []),
        ...(offerEach
          ? [{ key: 'each', label: s.saveEach, onSelect: () => void downloadEach(files) }]
          : []),
        ...(offerSaveAs
          ? [{ key: 'as', label: s.saveAs, onSelect: () => void saveWithDialog() }]
          : []),
        ...(canSave ? (alternatives ?? []) : []).map((alternative, index) => ({
          key: `other-${index}`,
          label: alternative.label,
          onSelect: () => void saveAlternative(alternative),
        })),
      ];

  // Run, then Cancel, then Save are one button in one spot through a whole
  // job: the same element, so focus and the pointer are already on it.
  const mainVariant = working || stale ? 'secondary' : 'primary';
  const split = menu.length > 0;
  const mainButton = working
    ? { text: s.cancel, name: undefined, icon: <Square aria-hidden="true" />, act: onCancel }
    : copyOnly
      ? { text: s.copySummary, name: undefined, icon: <Copy aria-hidden="true" />, act: copy }
      : shareFirst
        ? {
            text: s.saveOrShare,
            name:
              shareKind === 'zip'
                ? s.saveOrShareZipNamed(name, size)
                : several
                  ? s.saveOrShareFilesNamed(files.length)
                  : s.saveOrShareNamed(name, size),
            icon:
              busy !== null || !imageReady ? (
                <Spinner className="size-4" />
              ) : (
                <Share2 aria-hidden="true" />
              ),
            act: () => void saveOrShare(),
          }
        : {
            text: several ? s.saveZip : s.save,
            name: several ? s.saveZipNamed(name, size) : s.saveNamed(name, size),
            icon:
              busy === 'save' ? <Spinner className="size-4" /> : <Download aria-hidden="true" />,
            act: () => void save(),
          };
  const showMain = working ? Boolean(onCancel) : canSave || copyOnly;
  const savesHere = !working && !copyOnly && canSave;
  const mainDisabled = busy !== null || (savesHere && shareFirst && !imageReady);

  const shareName =
    shareKind === 'text'
      ? s.shareText
      : shareKind === 'zip'
        ? s.shareZipNamed(name, files.length)
        : shareKind === 'files' && several
          ? s.shareFilesNamed(files.length)
          : s.shareNamed(name);
  const shareNote = shareFirst
    ? several
      ? s.saveOrShareNoteFiles
      : s.saveOrShareNoteFile
    : shareKind === 'text'
      ? s.shareNoteText
      : several
        ? s.shareNoteFiles
        : s.shareNoteFile;

  const nameText = <span className="min-w-0 text-sm font-medium break-all text-ink">{name}</span>;

  return (
    <section
      ref={root}
      role={region ? undefined : 'group'}
      aria-label={label}
      data-result-bar=""
      data-status={status}
      data-saves={savesByKey ? '' : undefined}
      className={cx(
        'animate-fade rounded-lg border p-3 sm:p-4',
        stale ? 'border-line bg-sunken' : 'border-accent-line bg-surface shadow-lift',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-px flex size-5 shrink-0 items-center justify-center">
          {working ? (
            <Spinner />
          ) : status === 'done' ? (
            <Tick />
          ) : status === 'partial' ? (
            <TriangleAlert aria-hidden="true" className="size-[18px] text-warn" />
          ) : status === 'stopped' ? (
            <CircleStop aria-hidden="true" className="size-[18px] text-ink-soft" />
          ) : (
            <RotateCw aria-hidden="true" className="size-4 text-ink-faint" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3
            ref={heading}
            tabIndex={-1}
            className="rounded-xs text-[15px] leading-snug font-semibold text-ink"
          >
            {working ? (
              (progressLabel ?? s.working)
            ) : (
              <>
                {stale ? (
                  <span className="font-normal text-ink-soft">{staleNote ?? s.staleNote} </span>
                ) : null}
                <span>{headline}</span>
                {detail ? (
                  <>
                    <span aria-hidden="true" className="font-normal text-ink-faint">
                      {' · '}
                    </span>
                    <span className="font-normal text-ink-soft">{detail}</span>
                  </>
                ) : null}
              </>
            )}
          </h3>

          {working ? <ProgressBar value={progress} label={s.progress} className="mt-2.5" /> : null}

          {!working && name && editing ? (
            <RenameForm
              name={name}
              onDone={(typed) => {
                const to = renameFile(name, typed);
                if (to && to !== original) setRenamed({ from: original, to });
                else if (to === original) setRenamed(null);
                backToPencil.current = true;
                setEditing(false);
              }}
              onCancel={() => {
                backToPencil.current = true;
                setEditing(false);
              }}
            />
          ) : null}
          {!working && name && !editing ? (
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              {single && !listed ? (
                <button
                  type="button"
                  aria-label={s.download(name)}
                  title={draggable ? s.dragOut : undefined}
                  draggable={draggable}
                  onDragStart={draggable ? onDragStart : undefined}
                  onDragEnd={draggable ? onDragEnd : undefined}
                  onClick={() => void save()}
                  className={cx(
                    'flex min-h-6 min-w-0 items-center rounded-xs text-left underline decoration-line-strong underline-offset-4 hover:decoration-ink max-sm:min-h-11 pointer-coarse:min-h-11',
                    draggable && 'cursor-grab active:cursor-grabbing',
                  )}
                >
                  {nameText}
                </button>
              ) : draggable ? (
                <span
                  draggable
                  title={s.dragOut}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  className="flex min-w-0 cursor-grab active:cursor-grabbing"
                >
                  {nameText}
                </span>
              ) : (
                nameText
              )}
              {size ? (
                <span className="font-mono text-xs text-ink-faint tabular">{size}</span>
              ) : null}
              <IconButton
                ref={pencil}
                label={s.rename(name)}
                icon={<Pencil aria-hidden="true" />}
                onClick={() => setEditing(true)}
                className={cx('-my-1.5 [&>svg]:size-3.5', TOUCH)}
              />
            </p>
          ) : null}

          {status === 'partial' && onShowProblem ? (
            <button
              type="button"
              onClick={onShowProblem}
              className="mt-1 flex min-h-6 items-center rounded-xs text-[13px] font-medium text-accent-text underline underline-offset-4 max-sm:min-h-11 pointer-coarse:min-h-11"
            >
              {s.showProblem}
            </button>
          ) : null}
        </div>
      </div>

      {!working && children ? (
        <div className="mt-3 overflow-hidden rounded-md border border-line bg-surface">
          {children}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {showMain ? (
          <span className="flex max-sm:flex-1">
            <Button
              ref={main}
              variant={mainVariant}
              size="lg"
              icon={mainButton.icon}
              aria-label={mainButton.name}
              aria-keyshortcuts={savesHere ? 'Control+S Meta+S' : undefined}
              title={
                savesHere && keys ? s.withShortcut(mainButton.text, shortcutLabel('s')) : undefined
              }
              disabled={mainDisabled}
              onClick={mainButton.act}
              className={cx('max-sm:h-12 max-sm:flex-1', split && 'rounded-r-none')}
            >
              {mainButton.text}
            </Button>
            {split ? (
              <SaveMenu
                items={menu}
                variant={mainVariant === 'primary' ? 'primary' : 'secondary'}
                disabled={busy !== null}
              />
            ) : null}
          </span>
        ) : null}
        {!working && canCopy && !copyOnly ? (
          <Button
            size="lg"
            icon={<Copy aria-hidden="true" />}
            aria-label={text ? (text.copyLabel ?? s.copy) : s.copyImage}
            onClick={copy}
            className="max-sm:h-12 max-sm:flex-1"
          >
            {s.copy}
          </Button>
        ) : null}
        {shareKind && !shareFirst ? (
          <Button
            size="lg"
            icon={
              busy === 'share' || !imageReady ? (
                <Spinner className="size-4" />
              ) : (
                <Share2 aria-hidden="true" />
              )
            }
            aria-label={shareName}
            disabled={busy !== null || !imageReady}
            onClick={() => void shareIt()}
            className="max-sm:h-12 max-sm:flex-1"
          >
            {s.share}
          </Button>
        ) : null}
        {!working && onPrint ? (
          <Button
            // Where printing is the only way out, it is the filled button.
            variant={showMain ? 'secondary' : 'primary'}
            size="lg"
            icon={<Printer aria-hidden="true" />}
            onClick={onPrint}
            className="max-sm:h-12 max-sm:flex-1"
          >
            {printLabel ?? s.print}
          </Button>
        ) : null}
        {!working && onRunAgain ? (
          <Button
            variant={stale ? 'primary' : 'secondary'}
            size="lg"
            icon={<RotateCw aria-hidden="true" />}
            aria-keyshortcuts={runShortcut ? 'Control+Enter Meta+Enter' : undefined}
            title={
              runShortcut ? s.withShortcut(runAgainLabel ?? s.runAgain, runShortcut) : undefined
            }
            onClick={runAgain}
            className="max-sm:h-12 max-sm:basis-full sm:ml-auto"
          >
            {runAgainLabel ?? s.runAgain}
          </Button>
        ) : null}
      </div>

      {zipWaiting ? (
        <p role="status" className="mt-2.5 text-[13px] font-medium text-ink">
          {shareFirst ? s.zipReadyAgain : s.zipReady}
        </p>
      ) : null}
      {shareKind && !noteSeen ? (
        <div className="mt-3 flex items-start gap-2 rounded-md bg-sunken py-1.5 pr-1 pl-3 text-[13px] text-ink-soft">
          <p className="min-w-0 flex-1 py-1">{shareNote}</p>
          <IconButton
            label={s.hideNote}
            icon={<X aria-hidden="true" />}
            onClick={() => setNoteSeen(true)}
            className={TOUCH}
          />
        </div>
      ) : null}

      {!working && next && next.length > 0 ? (
        <div className="-mx-3 mt-3 flex scrollbar-slim items-center gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          <span className="label-caps shrink-0">{s.next}</span>
          {next.slice(0, 3).map((tool) => (
            <a
              key={tool.id}
              href={toolPath(tool.id)}
              aria-label={s.sendTo(tool.action, name, tool.title)}
              onClick={(event) => onNext?.(tool, event)}
              className={buttonClass('secondary', 'md', 'max-sm:h-11 pointer-coarse:h-11')}
            >
              {tool.action}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </a>
          ))}
        </div>
      ) : null}
    </section>
  );
}
