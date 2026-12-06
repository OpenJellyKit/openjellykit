'use client';

/**
 * Reads the facts of the files in the set, a few at a time, and writes them
 * back in batches so that hundreds of files do not mean hundreds of redraws.
 *
 * Two passes. The first is the cheap one every file gets: its first and last
 * bytes (src/lib/file-facts.ts). The second asks the browser what only it can
 * answer, and only for kinds where that is in doubt: whether it can decode an
 * image format (once per format per page), and how long a recording runs.
 */
import { readFacts, withMediaProbe, withSignal, type FileFacts } from '@/lib/file-facts';
import { kindById } from '@/lib/file-kinds';
import { fileSetStore, setFacts, type SetItem } from './file-set';

const READ_AT_ONCE = 4;
const FLUSH_MS = 160;
/** Larger than this and decoding a picture just to ask a question is not worth it. */
const MAX_PROBE_IMAGE_BYTES = 60 * 1024 * 1024;
const MAX_PROBE_MEDIA_BYTES = 2 * 1024 ** 3;
const MEDIA_TIMEOUT_MS = 1500;
/** Enough to describe a set; a folder of five hundred recordings is not played through. */
const MAX_MEDIA_PROBES = 12;

const started = new Set<string>();
const waiting: SetItem[] = [];
let active = 0;
let results = new Map<string, FileFacts | 'unreadable'>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let lastFlush = -Infinity;
let mediaProbes = 0;

function flush(): void {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  lastFlush = performance.now();
  if (results.size === 0) return;
  const batch = results;
  results = new Map();
  setFacts(batch);
}

function report(id: string, facts: FileFacts | 'unreadable'): void {
  results.set(id, facts);
  // The first result is shown at once: one dropped file should be answered in
  // well under a tenth of a second. Results that follow closely are batched.
  const wait = Math.max(0, FLUSH_MS - (performance.now() - lastFlush));
  flushTimer ??= setTimeout(flush, wait);
}

/* ---- What only the browser can say -------------------------------------- */

/** Formats some browsers show and others do not. Asked once each. */
const DOUBTFUL_IMAGES = new Set(['image/tiff', 'image/jxl', 'image/avif']);
/** Formats no browser shows. */
const NEVER_SHOWN = new Set(['image/vnd.adobe.photoshop']);
const decodes = new Map<string, Promise<boolean>>();

function canDecode(kind: string, file: File): Promise<boolean> | null {
  if (NEVER_SHOWN.has(kind)) return Promise.resolve(false);
  if (!DOUBTFUL_IMAGES.has(kind)) return null;
  let answer = decodes.get(kind);
  if (!answer) {
    if (file.size > MAX_PROBE_IMAGE_BYTES || typeof createImageBitmap !== 'function') return null;
    answer = createImageBitmap(file).then(
      (bitmap) => {
        bitmap.close();
        return true;
      },
      () => false,
    );
    decodes.set(kind, answer);
  }
  return answer;
}

function probeMedia(
  file: File,
  video: boolean,
): Promise<{ durationSec?: number; width?: number; height?: number; failed?: boolean }> {
  return new Promise((resolve) => {
    const element = document.createElement(video ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    const finish = (probe: {
      durationSec?: number;
      width?: number;
      height?: number;
      failed?: boolean;
    }) => {
      clearTimeout(timer);
      element.removeAttribute('src');
      element.load();
      URL.revokeObjectURL(url);
      resolve(probe);
    };
    // Slow is not the same as broken: a timeout claims nothing.
    const timer = setTimeout(() => finish({}), MEDIA_TIMEOUT_MS);
    element.preload = 'metadata';
    element.muted = true;
    element.onloadedmetadata = () => {
      const duration = element.duration;
      finish({
        ...(Number.isFinite(duration) && duration > 0 ? { durationSec: duration } : {}),
        ...(element instanceof HTMLVideoElement && element.videoWidth > 0
          ? { width: element.videoWidth, height: element.videoHeight }
          : {}),
      });
    };
    element.onerror = () => finish({ failed: true });
    element.src = url;
  });
}

async function enrich(item: SetItem, facts: FileFacts): Promise<FileFacts> {
  const family = kindById(facts.kind)?.family;
  if (family === 'image') {
    const answer = canDecode(facts.kind, item.file);
    return answer && !(await answer) ? withSignal(facts, 'undecodable') : facts;
  }
  if (
    (family === 'audio' || family === 'video') &&
    facts.durationSec === undefined &&
    item.file.size <= MAX_PROBE_MEDIA_BYTES &&
    mediaProbes < MAX_MEDIA_PROBES
  ) {
    mediaProbes += 1;
    return withMediaProbe(facts, await probeMedia(item.file, family === 'video'));
  }
  return facts;
}

/* ---- The queue ---------------------------------------------------------- */

async function read(item: SetItem): Promise<void> {
  try {
    const facts = await readFacts(item.file);
    report(item.id, facts);
    const more = await enrich(item, facts).catch(() => facts);
    if (more !== facts) report(item.id, more);
  } catch {
    // The browser could not read the file at all: moved, or not downloaded.
    report(item.id, 'unreadable');
  }
}

/*
 * Small files are read as fast as they can be asked for, so five hundred of
 * them would otherwise be one long uninterrupted stretch of work and the page
 * would not paint until it was over. Work is counted per slice, and once a
 * slice has used its share the next file waits for the next animation frame,
 * so a frame is drawn in between even in engines like WebKit that run
 * MessageChannel tasks back to back before painting.
 *
 * A hidden tab draws no frames: there the slice ends with a message, which,
 * unlike a timer, a background tab does not slow to one a second. If a tab is
 * hidden while it is waiting for a frame, `visibilitychange` ends the wait at
 * once so subsequent slices run over the message channel without ever racing a
 * timer against slow visible frames.
 */
const TURN_BUDGET_MS = 8;
const turnMessages = typeof MessageChannel === 'function' ? new MessageChannel() : null;
let turnOpen = false;
let turnStart = 0;
let resumeNextTurn = false;
let endTurn: (() => void) | null = null;
if (turnMessages) turnMessages.port1.onmessage = () => endTurn?.();

function scheduleNextTurn(): void {
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') resume();
  };
  const resume = () => {
    if (endTurn !== resume) return;
    endTurn = null;
    if (frame !== undefined) cancelAnimationFrame(frame);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    turnOpen = false;
    if (resumeNextTurn) {
      resumeNextTurn = false;
      pump();
    }
  };
  endTurn = resume;
  if (typeof requestAnimationFrame === 'function' && document.visibilityState !== 'hidden') {
    document.addEventListener('visibilitychange', onVisibility);
    frame = requestAnimationFrame(() => {
      frame = undefined;
      resume();
    });
  } else if (turnMessages) {
    turnMessages.port2.postMessage(0);
  } else {
    timer = setTimeout(resume, 0);
  }
}

/** Whether this slice of reading has used its share before the next frame. */
function turnSpent(): boolean {
  const now = performance.now();
  if (!turnOpen) {
    turnOpen = true;
    turnStart = now;
    scheduleNextTurn();
  }
  return now - turnStart > TURN_BUDGET_MS;
}

function pump(): void {
  while (active < READ_AT_ONCE) {
    if (turnSpent()) {
      resumeNextTurn = true;
      return;
    }
    const next = waiting.shift();
    if (!next) return;
    // Removed from the set while it waited: nothing to read.
    if (!liveIds().has(next.id)) continue;
    active += 1;
    void read(next).finally(() => {
      active -= 1;
      pump();
      if (active === 0 && waiting.length === 0 && results.size > 0) flush();
    });
  }
}

/** The ids in the set now. Looked up once per change of the set, not once per file. */
let liveFor: readonly SetItem[] | null = null;
let live = new Set<string>();
function liveIds(): Set<string> {
  const items = fileSetStore.get().items;
  if (items !== liveFor) {
    liveFor = items;
    live = new Set(items.map((item) => item.id));
  }
  return live;
}

/** Starts reading every file in the set that has not been read. Safe to call often. */
export function readPendingFacts(): void {
  for (const item of fileSetStore.get().items) {
    if (item.facts !== null || item.unreadable || started.has(item.id)) continue;
    started.add(item.id);
    waiting.push(item);
  }
  pump();
}
