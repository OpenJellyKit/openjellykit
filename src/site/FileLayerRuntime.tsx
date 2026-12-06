'use client';

import { Files, FolderOpen, TextCursorInput } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { currentTextTargets } from '@/lib/file-targets';
import { fromFiles, namePasted, readDropped, type TreeResult } from '@/lib/file-tree';
import {
  answerClaims,
  claimLocal,
  claimRemote,
  HANDOFF_CHANNEL,
  tokenFromHash,
  type Handoff,
} from '@/lib/handoff';
import { Button } from '@/ui/Button';
import { Notice } from '@/ui/feedback';
import { toast } from '@/ui/toast';
import { deliverFiles, deliverText, toolOnPage, toolReady } from './file-delivery';
import { FILE_ANSWER_ID, FILE_TRAY_ID } from './file-entry-ids';
import { loadFileIndex } from './file-index-client';
import { collect, give, onGiven, type Incoming } from './file-inbox';
import {
  addFiles,
  clearSet,
  closeLauncher,
  fileSetStore,
  forgetFiles,
  openLauncher,
  setText,
} from './file-set';
import { useChromeCode } from './lazy-chrome';
import { s } from '@/strings/site/files';

const loadLauncher = () => import('./FileLauncher');

/* ----------------------------------------------------------------------- */
/* What arrives                                                             */
/* ----------------------------------------------------------------------- */

const IMAGE_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/** What a Paste button's read of the clipboard holds: images as files, or text. */
async function fromClipboard(
  reading: Promise<ClipboardItems | null | undefined>,
): Promise<{ files: File[]; text?: string } | null> {
  try {
    const got = await reading;
    if (!got) return null;
    const files: File[] = [];
    let text: string | undefined;
    for (const item of got) {
      const image = item.types.find((type) => type in IMAGE_EXTENSION);
      if (image) {
        const blob = await item.getType(image);
        files.push(new File([blob], `image.${IMAGE_EXTENSION[image]}`, { type: image }));
      } else if (item.types.includes('text/plain')) {
        text = await (await item.getType('text/plain')).text();
      }
    }
    return text === undefined ? { files } : { files, text };
  } catch {
    return null;
  }
}

async function receive(incoming: Incoming): Promise<void> {
  let files = incoming.files ?? [];
  let text = incoming.text;

  if (incoming.clipboard) {
    const pasted = await fromClipboard(incoming.clipboard);
    if (!pasted) {
      toast(s.pasteBlocked, { durationMs: 7000 });
      return;
    }
    files = pasted.files;
    text = pasted.text;
    if (files.length === 0 && !text?.trim()) {
      toast(s.clipboardEmpty);
      return;
    }
  }

  const tree: TreeResult = incoming.entries?.some(Boolean)
    ? await readDropped(incoming.entries, files)
    : fromFiles(files);
  if (incoming.source === 'paste') {
    tree.items = tree.items.map((item) => ({ ...item, file: namePasted(item.file) }));
  }

  if (tree.items.length === 0) {
    if (text?.trim()) receiveText(text, incoming);
    else if (tree.system > 0) toast(s.nothingToOpen);
    return;
  }
  await receiveFiles(tree, incoming);
}

function receiveText(text: string, incoming: Incoming): void {
  const page = toolOnPage();
  const set = fileSetStore.get();
  // Text pasted while files are being looked at joins them as a file, so it
  // does not sweep them away. What it is gets worked out from its contents.
  if (set.open && set.items.length > 0) {
    addFiles([{ file: new File([text], 'pasted-text.txt', { type: 'text/plain' }) }]);
    return;
  }
  // On a tool that takes text, text pasted beside its field was meant for it.
  if (
    page &&
    !incoming.find &&
    !set.open &&
    currentTextTargets().some((t) => t.toolId === page.id)
  ) {
    deliverText(page, text);
    toast(s.textAdded(page.title), { tone: 'ok' });
    return;
  }
  setText(text);
}

async function receiveFiles(tree: TreeResult, incoming: Incoming): Promise<void> {
  const page = toolOnPage();
  const set = fileSetStore.get();
  const about = {
    system: tree.system,
    truncated: tree.truncated,
    fromFolder: tree.fromFolder,
    from: incoming.from ?? null,
  };

  // A drop or a paste on the page of a tool that takes files goes to that
  // tool. Asking for the launcher (its drop strip, an "Open a file" button, a
  // file the tool refused) or having it open already goes to the launcher.
  const toTool =
    page !== null &&
    (incoming.forTool === true ||
      (page.takesFiles &&
        !incoming.find &&
        !set.open &&
        (incoming.source === 'drop' || incoming.source === 'paste')));
  // Files given while the launcher is open join what it shows. Given when it
  // is closed, they are a new question: what was left waiting makes way.
  if (!set.open) clearSet();
  // A file can arrive before the tool's own code has: until it has loaded and
  // registered where its files go, the page cannot tell what the tool takes.
  const tool = toTool && page ? await toolReady() : null;
  if (!tool) {
    addFiles(tree.items, { ...about, open: true });
    return;
  }

  const delivered = await deliverFiles(
    tool,
    tree.items.map((item) => item.file),
    { pasted: incoming.source === 'paste' },
  );
  if (delivered.taken.length > 0) {
    toast(s.addedToTool(delivered.taken.length, tool.title), { tone: 'ok' });
  }
  if (delivered.left.length > 0) {
    const left = new Set(delivered.left);
    addFiles(
      tree.items.filter((item) => left.has(item.file)),
      {
        ...about,
        open: true,
        context:
          delivered.taken.length > 0
            ? { kind: 'took', title: tool.title, count: delivered.taken.length }
            : { kind: delivered.paused ? 'paused' : 'refused', title: tool.title },
      },
    );
  }
}

/* ----------------------------------------------------------------------- */
/* Hand-off: a link from the launcher brought this page here                */
/* ----------------------------------------------------------------------- */

type ClaimResult = 'none' | 'done' | 'lost';

async function claimHandoff(): Promise<ClaimResult> {
  const token = tokenFromHash(location.hash);
  if (!token) return 'none';
  // Out of the address at once: it is not for copying, bookmarking or history.
  history.replaceState(history.state, '', location.pathname + location.search);

  let handoff: Handoff | null = claimLocal(token);
  const local = handoff !== null;
  if (!handoff && typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel(HANDOFF_CHANNEL);
    handoff = await claimRemote(channel, token);
    channel.close();
  }
  if (!handoff) return 'lost';

  const page = await toolReady();
  // Not a tool page, or a tool that did not load: the files stay ready here.
  if (!page) {
    if (!local) addFiles(handoff.items, { open: false });
    return 'done';
  }

  if (handoff.items.length === 0 && handoff.text !== undefined) {
    if (deliverText(page, handoff.text)) toast(s.textAdded(page.title), { tone: 'ok' });
    else toast(s.textNoField(page.title), { durationMs: 7000 });
    if (local) clearSet();
    return 'done';
  }

  const files = handoff.items.map((item) => item.file);
  const delivered = await deliverFiles(page, files);
  // What the end-to-end tests and the reachability sweep look for.
  page.section.setAttribute('data-handoff-received', String(delivered.taken.length));
  if (local) {
    forgetFiles(delivered.taken);
    // Pasted text that was handed over as a file has been used too.
    if (delivered.taken.length > 0 && fileSetStore.get().text !== null) clearSet();
  } else if (delivered.left.length > 0) {
    // In a new tab the rest would be lost with the claim: keep them ready here.
    const left = new Set(delivered.left);
    addFiles(
      handoff.items.filter((item) => left.has(item.file)),
      { open: false },
    );
  }
  if (delivered.left.length === 0) toast(s.openedInTool(files.length, page.title), { tone: 'ok' });
  else if (delivered.taken.length > 0) {
    toast(s.tookSome(delivered.taken.length, files.length, page.title), { durationMs: 7000 });
  } else if (delivered.paused) toast(s.toolBusy(page.title), { durationMs: 7000 });
  else toast(s.tookNone(page.title), { tone: 'danger', durationMs: 7000 });
  return 'done';
}

/* ----------------------------------------------------------------------- */
/* What it shows                                                            */
/* ----------------------------------------------------------------------- */

/** Stands in for the launcher when its code could not load. The files are kept. */
function LauncherUnavailable() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      aria-label={s.openAFile}
      onClose={closeLauncher}
      className="mx-auto mt-[10vh] w-[min(40rem,calc(100vw-1.5rem))] max-w-none rounded-xl border border-line-strong bg-surface p-0 shadow-pop"
    >
      <p role="alert" className="px-4 py-8 text-center text-sm text-danger">
        {s.launcherCouldNotLoad}
      </p>
      <div className="flex justify-end border-t border-line px-4 py-2">
        <Button variant="ghost" size="sm" onClick={closeLauncher}>
          {s.close}
        </Button>
      </div>
    </dialog>
  );
}

/** Said in the tool's place when the files a link stood for could not be had. */
function LostNotice({ onDone }: { onDone: () => void }) {
  return (
    <Notice
      tone="warn"
      role="status"
      title={s.lostTitle}
      className="mb-4"
      actions={
        <>
          <label className="relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-field bg-surface px-2.5 text-[13px] font-medium text-ink hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
            <FolderOpen aria-hidden="true" className="size-4" />
            {s.chooseAgain}
            <input
              type="file"
              multiple
              className="sr-only"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                if (files.length === 0) return;
                give({ files, source: 'picker', forTool: true });
                onDone();
              }}
            />
          </label>
          <Button variant="ghost" size="sm" onClick={onDone}>
            {s.dismiss}
          </Button>
        </>
      }
    >
      {s.lostBody}
    </Notice>
  );
}

/**
 * The file layer proper. Loaded the first time a file is dragged in, pasted
 * or picked, or when a hand-off link opens a page; never before. It sorts out
 * what arrived, gives it to the page's tool or opens the launcher, completes
 * hand-offs (this page's own, and other tabs'), and shows the header's
 * "files ready" chip.
 */
export default function FileLayerRuntime() {
  const pathname = usePathname();
  const set = useSyncExternalStore(
    fileSetStore.subscribe,
    fileSetStore.get,
    fileSetStore.getServerSnapshot,
  );
  const launcher = useChromeCode(loadLauncher);
  const [lost, setLost] = useState<string | null>(null);
  // In the header, which is part of the layout: there for as long as the page is.
  const [tray] = useState(() => document.getElementById(FILE_TRAY_ID));

  // What the page's listener captured, now and from here on. One at a time
  // and in order, so a second drop waits for the first to be sorted out.
  useEffect(() => {
    let busy = false;
    const drain = async () => {
      if (busy) return;
      busy = true;
      for (let next = collect(); next.length > 0; next = collect()) {
        for (const incoming of next) await receive(incoming).catch(() => undefined);
      }
      busy = false;
    };
    onGiven(() => void drain());
    void drain();
    // The launcher's code and the list it ranks: fetched now, while the person
    // is still dragging or choosing, so the answer is there when they let go.
    void loadLauncher().catch(() => undefined);
    void loadFileIndex().catch(() => undefined);
    // And what the drop targets say while the file is still in the air.
    let stopNaming: (() => void) | undefined;
    let gone = false;
    void import('./file-drag-words').then(
      (words) => {
        if (!gone) stopNaming = words.watchDrags();
      },
      () => undefined,
    );
    return () => {
      gone = true;
      stopNaming?.();
      onGiven(null);
    };
  }, []);

  // An answer belongs to the page it was given on. Moving to another page puts
  // it away; the files wait under the header's chip, as when it is closed.
  useEffect(() => closeLauncher, [pathname]);

  // A page opened by a link from the launcher claims the files it stands for.
  useEffect(() => {
    const claim = () =>
      void claimHandoff()
        .then((result) => {
          if (result === 'none') return;
          if (result !== 'lost') return setLost(null);
          if (toolOnPage()) setLost(location.pathname);
          else {
            toast(s.lostToast, {
              durationMs: 9000,
              action: {
                label: s.openAFile,
                run: () => document.querySelector<HTMLElement>('[data-file-open]')?.click(),
              },
            });
          }
        })
        .catch(() => undefined);
    claim();
    window.addEventListener('hashchange', claim);
    return () => window.removeEventListener('hashchange', claim);
  }, [pathname]);

  // Other tabs opened from this one's launcher ask here for their files.
  useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return;
    const channel = new BroadcastChannel(HANDOFF_CHANNEL);
    const stop = answerClaims(channel);
    return () => {
      stop();
      channel.close();
    };
  }, []);

  const { request } = launcher;
  useEffect(() => {
    if (set.open) request();
  }, [set.open, request]);

  const waiting = set.items.length > 0 || set.text !== null;
  // The home page answers in place, under its hero; every other page in a dialog.
  const inPage = set.open ? document.getElementById(FILE_ANSWER_ID) : null;
  const noticeSlot =
    lost === pathname ? document.querySelector<HTMLElement>('[data-file-notice]') : null;

  return (
    <>
      {tray && waiting && !set.open
        ? createPortal(
            <button
              type="button"
              onClick={() => openLauncher('tray')}
              aria-label={
                set.items.length > 0 ? s.filesReadyLabel(set.items.length) : s.textReadyLabel
              }
              className="flex h-9 animate-fade items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-2.5 text-[13px] font-medium text-ink hover:bg-accent-soft/70"
            >
              {set.items.length > 0 ? (
                <Files aria-hidden="true" className="size-4 text-accent-text" />
              ) : (
                <TextCursorInput aria-hidden="true" className="size-4 text-accent-text" />
              )}
              <span className="max-sm:sr-only">
                {set.items.length > 0 ? s.filesReady(set.items.length) : s.textReady}
              </span>
              <span aria-hidden="true" className="tabular sm:hidden">
                {set.items.length > 0 ? set.items.length : null}
              </span>
            </button>,
            tray,
          )
        : null}
      {noticeSlot ? createPortal(<LostNotice onDone={() => setLost(null)} />, noticeSlot) : null}
      {set.open ? (
        launcher.Component ? (
          inPage ? (
            createPortal(<launcher.Component inline />, inPage)
          ) : (
            <launcher.Component />
          )
        ) : launcher.status === 'failed' ? (
          <LauncherUnavailable />
        ) : null
      ) : null}
    </>
  );
}
