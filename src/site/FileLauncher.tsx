'use client';

import {
  BookOpen,
  Box,
  Captions,
  ChevronRight,
  ClipboardPaste,
  ExternalLink,
  File as FileGlyph,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FolderOpen,
  HardDriveDownload,
  KeyRound,
  Mail,
  Plus,
  Presentation,
  Search,
  ShieldCheck,
  TriangleAlert,
  Type,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react';
import { categoryHues } from '@/content/categories';
import { synonymGroups } from '@/content/synonyms';
import { cx } from '@/lib/cx';
import { kindById, type FileFamily } from '@/lib/file-kinds';
import { rankTextTools, type Ranked, type Ranking, type RankTool } from '@/lib/file-rank';
import { createScopedSearch } from '@/lib/file-search';
import { MAX_SET_FILES } from '@/lib/file-tree';
import { hrefWithToken, type Handoff } from '@/lib/handoff';
import { scrollBehavior } from '@/lib/motion-nav';
import { classifyText, textFileKind, type TextMatch } from '@/lib/paste-classify';
import { toolPath } from '@/lib/tool-path';
import { Button, IconButton } from '@/ui/Button';
import { Kbd, Spinner } from '@/ui/primitives';
import { useStore } from '@/ui/store-hooks';
import { ANSWER_DETAIL_CLASS, answerRowClass, answerTitleClass } from './answer-row';
import { hueOf } from './category-hues';
import { deliverText, toolOnPage } from './file-delivery';
import { FILE_ANSWER_EVENT, FILE_TRAY_ID, HOME_SEARCH_ID } from './file-entry-ids';
import { readPendingFacts } from './file-facts-queue';
import { useFileIndex } from './file-index-client';
import { give } from './file-inbox';
import {
  announcement,
  blockedGroups,
  factLine,
  firstDuplicate,
  kindLabel,
  launcherTitle,
  middleTruncate,
  onlyGenericTools,
  rankItems,
  reasonText,
  subsetsOf,
  summaryByKind,
  usable,
  warningsOf,
} from './file-launcher-model';
import {
  clearSet,
  closeLauncher,
  fileSetStore,
  forgetFiles,
  handoffToken,
  removeItems,
  restoreItems,
  takeOpenedFromTray,
  type SetItem,
} from './file-set';
import { Link } from './Link';
import { familyHue } from './kind-tabs';
import { isOpenFileShortcut, isTyping } from './palette-shortcut';
import { openPalette } from './palette-store';
import { loadSearchEngine } from './search-client';
import { favoritesStore, recentsStore } from './user-data';
import { s } from '@/strings/site/files';

const FAMILY_ICON: Record<FileFamily, LucideIcon> = {
  pdf: FileText,
  image: FileImage,
  audio: FileAudio,
  video: FileVideo,
  text: FileText,
  data: FileJson,
  sheet: FileSpreadsheet,
  document: FileText,
  slides: Presentation,
  ebook: BookOpen,
  archive: FileArchive,
  font: Type,
  code: FileCode,
  subtitle: Captions,
  email: Mail,
  model3d: Box,
  key: KeyRound,
  binary: FileGlyph,
};

/** Above this many files the list folds into a summary by kind. */
const FOLD_ABOVE = 8;
const FOLD_ABOVE_NARROW = 3;
/** A reason that sets more tools apart than this starts folded. */
const FOLD_BLOCKED_ABOVE = 3;
const UNDO_MS = 8000;
const NARROW = '(max-width: 639px)';

function subscribeNarrow(listener: () => void) {
  const query = window.matchMedia(NARROW);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

/** The files a link stands for, asked for when the link is followed. */
function provideFiles(key: string): () => Handoff | null {
  return () => {
    const ready = usable(fileSetStore.get().items);
    const chosen =
      key === 'all'
        ? ready
        : ready.filter((item) => kindById(item.facts?.kind ?? '')?.family === key);
    return {
      items: chosen.map((item) => ({
        file: item.file,
        ...(item.relativePath ? { relativePath: item.relativePath } : {}),
      })),
    };
  };
}

/* ----------------------------------------------------------------------- */
/* Rows                                                                     */
/* ----------------------------------------------------------------------- */

type RowProps = {
  tool: RankTool;
  /** The address that carries the hand-off: the tool's page plus the token. */
  href: string;
  reason?: string;
  /** A suggestion: taller, with a number key. */
  rank?: number;
  first?: boolean;
  oversize?: boolean;
  onChoose: (event: MouseEvent<HTMLAnchorElement>, tool: RankTool) => void;
};

function ToolRow({ tool, href, reason, rank, first, oversize, onChoose }: RowProps) {
  const level = rank === undefined ? 'rest' : first ? 'first' : 'top';
  return (
    <li
      // The best three arrive one after another, quickly: an answer being given, not a page loading.
      style={rank === undefined ? undefined : { animationDelay: `${(rank - 1) * 40}ms` }}
      className={cx('flex items-stretch', rank !== undefined && 'animate-row')}
    >
      <Link
        href={href}
        data-row=""
        data-suggestion={rank === undefined ? undefined : rank}
        onClick={(event) => onChoose(event, tool)}
        className={answerRowClass(
          level,
          'flex-1 rounded-r-none border-r-0 focus-visible:-outline-offset-2',
        )}
      >
        <span
          aria-hidden="true"
          style={{ '--hue': hueOf(categoryHues, tool.id) } as CSSProperties}
          className="cat-dot size-2 shrink-0 rounded-full"
        />
        <span className="min-w-0 flex-1">
          <span className={answerTitleClass(level)}>{tool.action}</span>
          <span className={cx(ANSWER_DETAIL_CLASS, 'sm:truncate')}>
            {tool.title}
            {reason ? <span className="text-ink-faint"> · {reason}</span> : null}
          </span>
        </span>
        {oversize ? (
          <span className="flex shrink-0 items-center gap-1 text-xs text-warn">
            <TriangleAlert aria-hidden="true" className="size-3.5" />
            <span className="max-sm:sr-only">{s.oversize}</span>
          </span>
        ) : null}
        {tool.heavy ? (
          // Said once in words under the list; on each row it is a mark.
          <span title={s.heavy} className="flex shrink-0 text-ink-faint">
            <HardDriveDownload aria-hidden="true" className="size-3.5" />
            <span className="sr-only">{s.heavy}</span>
          </span>
        ) : null}
        {rank === undefined ? null : (
          <span aria-hidden="true" className="max-lg:hidden">
            <Kbd>{rank}</Kbd>
          </span>
        )}
      </Link>
      <a
        href={href}
        target="_blank"
        rel="noopener"
        aria-label={s.openInNewTab(tool.title)}
        title={s.openInNewTab(tool.title)}
        className={cx(
          'flex w-11 shrink-0 items-center justify-center rounded-r-lg border text-ink-faint transition-colors duration-(--motion-quick) hover:text-ink',
          level === 'rest' && 'rounded-l-lg border-transparent hover:bg-sunken',
          level === 'top' && 'border-line bg-surface hover:bg-sunken',
          level === 'first' && 'border-accent-line bg-accent-soft hover:bg-surface',
        )}
      >
        <ExternalLink aria-hidden="true" className="size-4" />
      </a>
    </li>
  );
}

/** Said once under a list in which some tools carry the mark. */
function HeavyLegend({ tools }: { tools: readonly RankTool[] }) {
  if (!tools.some((tool) => tool.heavy)) return null;
  return (
    <p aria-hidden="true" className="mt-2 flex items-center gap-1.5 px-1 text-xs text-ink-faint">
      <HardDriveDownload className="size-3.5 shrink-0" />
      {s.heavy}
    </p>
  );
}

function FileRow({ item, onRemove }: { item: SetItem; onRemove: (item: SetItem) => void }) {
  const family = kindById(item.facts?.kind ?? '')?.family ?? 'binary';
  const Icon = FAMILY_ICON[family];
  const warnings = warningsOf(item);
  const folder = item.relativePath?.includes('/')
    ? item.relativePath.slice(0, item.relativePath.lastIndexOf('/'))
    : null;
  return (
    <li
      data-file={item.id}
      onKeyDown={(event) => {
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault();
          onRemove(item);
        }
      }}
      className="flex min-w-0 animate-row items-start gap-3 rounded-lg border border-line bg-canvas py-2 pr-1 pl-2.5"
    >
      {/* The color of the tab that came up for it while it was held over the window. */}
      <span
        aria-hidden="true"
        style={{ '--hue': familyHue(family) } as CSSProperties}
        className="cat-tint mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md"
      >
        <Icon strokeWidth={1.75} className="size-[1.125rem]" />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className="truncate text-sm font-semibold text-ink"
          title={item.relativePath ?? item.file.name}
        >
          {middleTruncate(item.file.name)}
        </p>
        <p className="text-[13px] text-ink-soft">
          {item.facts || item.unreadable ? (
            factLine(item).join(' · ')
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Spinner className="size-3" />
              {s.reading}
            </span>
          )}
        </p>
        {folder ? <p className="truncate text-xs text-ink-faint">{s.inFolder(folder)}</p> : null}
        {warnings.map((warning) => (
          <p key={warning} className="mt-1 flex items-start gap-1.5 text-[13px] text-ink">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-warn" />
            {warning}
          </p>
        ))}
      </div>
      <IconButton
        label={s.remove(item.file.name)}
        icon={<X aria-hidden="true" />}
        onClick={() => onRemove(item)}
        className="size-11 shrink-0 sm:size-9"
      />
    </li>
  );
}

function Heading({ children, id }: { children: string; id?: string }) {
  return (
    <h3 id={id} className="label-caps mb-2 px-0.5">
      {children}
    </h3>
  );
}

/* ----------------------------------------------------------------------- */
/* The launcher                                                             */
/* ----------------------------------------------------------------------- */

type Undo = { message: string; removed: { item: SetItem; index: number }[] };

/**
 * The file launcher: what the site shows when it is given a file. The files
 * with what was read from them, the three tools that fit best, every other
 * tool that fits, and a filter over those. Each tool is a link that carries
 * the files to it.
 *
 * On the home page it answers in place (`inline`): a region of the page, right
 * under the hero, where the tools for a typed query appear too. Everywhere
 * else it is a dialog: a centred panel on a desktop, a sheet from the bottom
 * on a phone. Loaded on demand (see FileLayerRuntime); the files it shows are
 * held by file-set.ts and survive its closing.
 */
export default function FileLauncher({ inline = false }: { inline?: boolean }) {
  const set = useSyncExternalStore(
    fileSetStore.subscribe,
    fileSetStore.get,
    fileSetStore.getServerSnapshot,
  );
  const index = useFileIndex();
  const favorites = useStore(favoritesStore);
  const recents = useStore(recentsStore);
  const narrow = useNarrow();

  // The frame: a dialog, or a region of the home page.
  const frameRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLInputElement>(null);
  const privacyId = useId();

  const [subsetKey, setSubsetKey] = useState('all');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [keywords, setKeywords] = useState<ReadonlyMap<string, readonly string[]>>(new Map());
  // Set when a tool is chosen, so closing does not also undo the navigation.
  const leaving = useRef(false);
  // Set when opening added a history entry for Back to close the sheet with.
  const pushed = useRef(false);
  const router = useRouter();

  /* ---- Opening, closing, focus ---- */

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const opener = document.activeElement;
    if (!(frame instanceof HTMLDialogElement)) {
      // One answer at a time under the hero: the query, if there is one, makes way.
      window.dispatchEvent(new Event(FILE_ANSWER_EVENT));
      headingRef.current?.focus({ preventScroll: true });
      return () => {
        if (leaving.current) return;
        // Closed from inside (Escape, the close button): back to what opened it, or
        // to the field above. Closed by typing or clicking elsewhere: focus is
        // already where the person put it.
        const active = document.activeElement;
        if (active !== document.body && active !== null && !frame?.contains(active)) return;
        const back =
          opener instanceof HTMLElement && opener !== document.body && opener.isConnected
            ? opener
            : document.getElementById(HOME_SEARCH_ID);
        back?.focus({ preventScroll: true });
      };
    }
    // The header's "files ready" chip is hidden while the launcher is open, so
    // the element that opened it is gone by now; its successor is drawn as the
    // launcher closes, in the same commit, and is focused once it is there.
    const fromTray = takeOpenedFromTray();
    if (!frame.open) frame.showModal();
    headingRef.current?.focus();
    return () => {
      if (frame.open) frame.close();
      if (leaving.current) return;
      // Back to what opened it. A drop or a paste has no opener: the page then.
      const back = () =>
        opener instanceof HTMLElement && opener !== document.body && opener.isConnected
          ? opener
          : ((fromTray ? document.querySelector<HTMLElement>(`#${FILE_TRAY_ID} button`) : null) ??
            document.getElementById('main'));
      if (!fromTray) back()?.focus({ preventScroll: true });
      else window.requestAnimationFrame(() => back()?.focus({ preventScroll: true }));
    };
  }, []);

  // In place, a query typed into the hero's field is a new question: this
  // answer makes way for it, and the files wait under the header's chip.
  //
  // Heard on `window`, last of all, and not on the field: closing draws the
  // page again, and a field drawn again between a keystroke and the field's own
  // handler for it is put back to what it held before. The keystroke was lost.
  useEffect(() => {
    if (!inline) return;
    const onInput = (event: Event) => {
      const typed = event.target;
      if (typed instanceof HTMLInputElement && typed.id === HOME_SEARCH_ID && typed.value.trim()) {
        closeLauncher();
      }
    };
    window.addEventListener('input', onInput);
    return () => window.removeEventListener('input', onInput);
  }, [inline]);

  // On a phone the Back gesture closes the sheet instead of leaving the page.
  // Done in layout, alongside showModal(), so Back cannot land before the
  // entry is pushed once the sheet is on screen.
  useLayoutEffect(() => {
    if (inline || !window.matchMedia(NARROW).matches) return;
    let popped = false;
    const onPop = () => {
      popped = true;
      closeLauncher();
    };
    history.pushState(history.state, '', location.href);
    pushed.current = true;
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!popped && !leaving.current) history.back();
    };
  }, [inline]);

  useEffect(() => {
    readPendingFacts();
  }, [set.items]);

  // Keywords make the filter find a tool by what people call it. Optional.
  useEffect(() => {
    let alive = true;
    loadSearchEngine().then(
      (engine) => {
        if (alive) setKeywords(new Map(engine.docs.map((doc) => [doc.id, doc.keywords])));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [undo]);

  /* ---- What to show ---- */

  const subsets = useMemo(() => subsetsOf(set.items), [set.items]);
  const activeKey = subsets.some((entry) => entry.key === subsetKey) ? subsetKey : 'all';
  const active = useMemo(
    () => subsets.find((entry) => entry.key === activeKey)?.items ?? set.items,
    [subsets, activeKey, set.items],
  );
  const ready = usable(active);
  const reading = set.items.filter((item) => !item.facts && !item.unreadable).length;

  const personal = useMemo(
    () => ({
      favorites: new Set(favorites.map((item) => item.id)),
      recent: recents.map((item) => item.id),
    }),
    [favorites, recents],
  );
  const ranking: Ranking | null = useMemo(
    () =>
      index.tools
        ? rankItems(active, index.tools, {
            fromFolder: set.fromFolder,
            personal,
            ...(set.from ? { excludeTool: set.from.toolId } : {}),
          })
        : null,
    [active, index.tools, personal, set.from, set.fromFolder],
  );

  const trimmed = query.trim();
  const searching = trimmed.length > 0;
  const everything = useMemo(
    () =>
      ranking ? [...ranking.byIntent.flatMap((group) => group.tools), ...ranking.blocked] : [],
    [ranking],
  );
  const search = useMemo(
    () => (searching ? createScopedSearch(everything, keywords, synonymGroups) : null),
    [everything, keywords, searching],
  );
  const found = search ? search(trimmed) : null;

  // Pasted text: what it is, the tools for it, and the file it would be.
  const textMatches: TextMatch[] = useMemo(
    () => (set.text === null ? [] : classifyText(set.text)),
    [set.text],
  );
  const textTools = useMemo(
    () => (index.tools ? rankTextTools(textMatches, index.tools) : []),
    [index.tools, textMatches],
  );
  const textFile = useMemo(() => {
    if (set.text === null) return null;
    const { kind, extension } = textFileKind(textMatches);
    return new File([set.text], `pasted-text.${extension}`, { type: kind });
  }, [set.text, textMatches]);
  const textFileRanking = useMemo(
    () =>
      textFile && index.tools
        ? rankItems(
            [
              {
                id: 'text',
                file: textFile,
                facts: { kind: textFile.type, confidence: 'text', signals: [], summary: [] },
              },
            ],
            index.tools,
          )
        : null,
    [index.tools, textFile],
  );

  const token = handoffToken(activeKey, provideFiles(activeKey));
  const hrefFor = (tool: RankTool) => hrefWithToken(toolPath(tool.id), token);
  const textToken =
    set.text === null
      ? ''
      : handoffToken('text', () => ({ items: [], text: fileSetStore.get().text ?? '' }));
  const textFileToken = textFile
    ? handoffToken('text-file', () => ({ items: [{ file: textFile }] }))
    : '';

  const title = launcherTitle(set.items, set.text);
  const said =
    set.text === null
      ? reading === 0
        ? announcement(active, ranking)
        : ''
      : index.tools
        ? s.announceText(textMatches[0]?.signal ?? 'prose', textTools.length)
        : '';

  const [onlyItem] = set.items;
  const onlyEmpty = set.items.length === 1 && onlyItem?.facts?.signals.includes('empty') === true;

  // Once there is something to choose, focus moves to the best choice: unless
  // the person has already moved it somewhere themselves.
  const firstHref = ranking?.top[0] ? hrefFor(ranking.top[0].tool) : textTools[0] ? 'text' : '';
  useEffect(() => {
    if (!firstHref || document.activeElement !== headingRef.current) return;
    frameRef.current?.querySelector<HTMLElement>('[data-suggestion]')?.focus({
      preventScroll: inline,
    });
  }, [firstHref, inline]);

  // Wait until the actual answer (tools, empty-file notice, or error) is rendered
  // rather than the loading placeholder: scrolling during the placeholder both
  // triggers a second jump once tools arrive (Firefox) and lets the height shrink
  // on an empty file cancel WebKit's in-flight smooth scroll via scroll anchoring.
  const answered = Boolean(
    firstHref ||
    onlyEmpty ||
    index.status === 'error' ||
    (set.text !== null
      ? index.tools !== null
      : set.items.length === 0 || (reading === 0 && index.tools !== null)),
  );
  // A file that joins an open answer (dropped from far down the page) brings it
  // back once read, but only when none of it is on screen: one added from inside
  // it ("Add more", undo) leaves the page where the person is.
  const shownFor = useRef<number | null>(null);
  const count = set.items.length;
  const settled = reading === 0;
  useEffect(() => {
    const frame = frameRef.current;
    if (!answered) shownFor.current = null;
    if (!inline || !answered || !frame) return;
    const before = shownFor.current;
    if (before !== null && (count <= before || !settled)) {
      if (count < before) shownFor.current = count;
      return;
    }
    shownFor.current = count;
    const box = frame.getBoundingClientRect();
    const out =
      before === null
        ? box.top < 0 || box.bottom > window.innerHeight
        : box.bottom <= 0 || box.top >= window.innerHeight;
    if (out) frame.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  }, [answered, inline, count, settled]);

  /* ---- Actions ---- */

  function choose(
    event: MouseEvent<HTMLAnchorElement>,
    tool: RankTool,
    handoff: () => Handoff | null,
  ) {
    // A new tab or window gets the files by asking this one: nothing to do here.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    const here = toolOnPage();
    if (here?.id !== tool.id) {
      // The link is followed; the page it opens claims the files by the token.
      leaving.current = true;
      closeLauncher();
      // The tool takes the place of the entry opening added, so that Back from
      // it comes to this page once, not to this page and then this page again.
      if (pushed.current) {
        event.preventDefault();
        router.replace(event.currentTarget.getAttribute('href') ?? toolPath(tool.id));
      }
      return;
    }
    // Already on that tool's page: nowhere to go, so the files go straight in,
    // and are no longer waiting here.
    event.preventDefault();
    const given = handoff();
    if (given && given.items.length > 0) {
      const files = given.items.map((item) => item.file);
      give({ files, source: 'picker', forTool: true });
      if (set.text === null) forgetFiles(files);
      else clearSet();
    } else if (given?.text !== undefined) {
      deliverText(here, given.text);
      clearSet();
    }
    closeLauncher();
  }

  function remove(item: SetItem) {
    const rows = [...(frameRef.current?.querySelectorAll<HTMLElement>('[data-file]') ?? [])];
    const at = rows.findIndex((row) => row.dataset.file === item.id);
    const next = rows[at + 1] ?? rows[at - 1];
    const removed = removeItems(new Set([item.id]));
    setUndo({ message: s.removed(item.file.name), removed });
    // Focus goes to the neighbouring file, or to "Add more" when none is left.
    window.requestAnimationFrame(() => {
      const target = next?.isConnected ? next.querySelector<HTMLElement>('button') : null;
      (target ?? frameRef.current?.querySelector<HTMLElement>('[data-add-more]'))?.focus();
    });
  }

  function clearAll() {
    const removed = removeItems(new Set(set.items.map((item) => item.id)));
    setUndo({ message: s.cleared(removed.length), removed });
    headingRef.current?.focus();
  }

  function restore() {
    if (!undo) return;
    restoreItems(undo.removed);
    setUndo(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const typing = isTyping(event.target);
    if (inline && event.key === 'Escape') {
      // What a dialog does by itself: Escape clears the filter first, then closes.
      event.preventDefault();
      if (query) setQuery('');
      else closeLauncher();
    } else if (isOpenFileShortcut(event)) {
      event.preventDefault();
      moreRef.current?.click();
    } else if (event.key === 'z' && (event.metaKey || event.ctrlKey) && !typing && undo) {
      event.preventDefault();
      restore();
    } else if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
      // Ours while the launcher is open: the page's "/" opens the site search.
      event.preventDefault();
      event.stopPropagation();
      filterRef.current?.focus();
    } else if (
      /^[1-9]$/.test(event.key) &&
      !typing &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      const row = frameRef.current?.querySelector<HTMLElement>(`[data-suggestion="${event.key}"]`);
      if (row) {
        event.preventDefault();
        row.click();
      }
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !typing) {
      const rows = [
        ...(frameRef.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []),
      ].filter((row) => row.offsetParent !== null);
      const at = rows.indexOf(document.activeElement as HTMLElement);
      const next = rows[at + (event.key === 'ArrowDown' ? 1 : -1)];
      if (at >= 0 && next) {
        event.preventDefault();
        next.focus();
      }
    }
  }

  /* ---- Pieces ---- */

  const fold = set.items.length > (narrow ? FOLD_ABOVE_NARROW : FOLD_ABOVE);
  const duplicate = useMemo(() => firstDuplicate(set.items), [set.items]);
  const summary = useMemo(() => (fold ? summaryByKind(set.items) : null), [fold, set.items]);
  const onlyKind =
    ready.length > 0 && new Set(ready.map((item) => item.facts?.kind)).size === 1
      ? ready[0]?.facts
      : null;

  const filesBlock =
    set.items.length === 0 ? null : (
      <section aria-label={s.yourFiles} className="px-4 pt-4 sm:px-5">
        {summary ? (
          <p className="text-sm text-ink">
            {summary.join(' · ')}{' '}
            <button
              type="button"
              onClick={() => setShowAll((current) => !current)}
              aria-expanded={showAll}
              className="rounded-xs font-medium text-accent-text underline underline-offset-2"
            >
              {showAll ? s.showFewer : s.showAll(set.items.length)}
            </button>
          </p>
        ) : null}
        {!fold || showAll ? (
          <ul
            className={cx(
              'grid gap-2',
              set.items.length > 1 && 'sm:grid-cols-2',
              fold && 'mt-2 max-h-56 overflow-y-auto overscroll-contain pr-1',
            )}
          >
            {set.items.map((item) => (
              <FileRow key={item.id} item={item} onRemove={remove} />
            ))}
          </ul>
        ) : null}
        {duplicate ? (
          <p className="mt-2 text-[13px] text-ink-soft">
            {s.duplicates(
              middleTruncate(duplicate[0].file.name, 24),
              middleTruncate(duplicate[1].file.name, 24),
            )}{' '}
            <button
              type="button"
              onClick={() => remove(duplicate[1])}
              className="rounded-xs font-medium text-accent-text underline underline-offset-2"
            >
              {s.removeCopy}
            </button>
          </p>
        ) : null}
        {set.system > 0 ? (
          <p className="mt-2 text-[13px] text-ink-faint">{s.skippedSystem(set.system)}</p>
        ) : null}
        {set.truncated ? (
          <p className="mt-2 text-[13px] text-ink-soft">{s.truncated(MAX_SET_FILES)}</p>
        ) : null}
      </section>
    );

  const controls = (
    <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3 sm:px-5">
      <label className="relative inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-md border border-field bg-surface px-3.5 text-sm font-medium text-ink transition-colors duration-(--motion-quick) hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent sm:h-9 sm:px-3 sm:text-[13px]">
        {set.items.length > 0 ? (
          <Plus aria-hidden="true" className="size-4" />
        ) : (
          <FolderOpen aria-hidden="true" className="size-4" />
        )}
        <span>{set.items.length > 0 ? s.addMore : s.chooseFiles}</span>
        <input
          ref={moreRef}
          data-add-more=""
          type="file"
          multiple
          className="sr-only"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length > 0) give({ files, source: 'picker', find: true });
            event.target.value = '';
          }}
        />
      </label>
      {'webkitdirectory' in HTMLInputElement.prototype ? (
        <label className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-ink-soft hover:bg-sunken hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent max-sm:hidden">
          {s.chooseFolder}
          <input
            type="file"
            multiple
            // Not in React's types: the attribute that makes a picker choose a folder.
            {...{ webkitdirectory: '' }}
            className="sr-only"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              if (files.length > 0) give({ files, source: 'folder', find: true });
              event.target.value = '';
            }}
          />
        </label>
      ) : null}
      <Button
        variant="ghost"
        size="md"
        data-file-paste=""
        icon={<ClipboardPaste aria-hidden="true" />}
        className="max-sm:h-11"
      >
        {s.paste}
      </Button>
      {set.items.length > 1 ? (
        <Button variant="ghost" size="md" className="ml-auto max-sm:h-11" onClick={clearAll}>
          {s.clearAll}
        </Button>
      ) : null}
    </div>
  );

  function rows(entries: readonly Ranked[], suggestions: boolean, total: number) {
    return entries.map((entry, position) => (
      <ToolRow
        key={entry.tool.id}
        tool={entry.tool}
        href={hrefFor(entry.tool)}
        reason={reasonText(entry.reason, total)}
        {...(suggestions ? { rank: position + 1, first: position === 0 } : {})}
        oversize={entry.oversize}
        onChoose={(event, tool) => choose(event, tool, provideFiles(activeKey))}
      />
    ));
  }

  let toolsBlock: React.ReactNode = null;
  if (set.text !== null) {
    toolsBlock = null;
  } else if (set.items.length === 0) {
    toolsBlock = (
      <div className="mx-4 mt-4 rounded-lg border-2 border-dashed border-accent-line bg-accent-soft/40 px-6 py-9 text-center sm:mx-5">
        <p className="text-[15px] font-semibold text-ink">{s.emptyTitle}</p>
        <p className="mt-1 text-[13px] text-ink-soft">{s.emptyHint}</p>
      </div>
    );
  } else if (onlyEmpty) {
    toolsBlock = <p className="px-4 pt-4 text-sm text-ink-soft sm:px-5">{s.onlyEmpty}</p>;
  } else if (index.status === 'error') {
    toolsBlock = (
      <div className="px-4 pt-4 sm:px-5">
        <p role="alert" className="text-sm text-danger">
          {s.indexFailed}
        </p>
        <Button size="sm" className="mt-2" onClick={index.retry}>
          {s.tryAgain}
        </Button>
      </div>
    );
  } else if (!ranking) {
    toolsBlock = (
      <div className="px-4 pt-4 sm:px-5" aria-busy="true">
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="h-14 animate-pulse rounded-lg border border-line bg-sunken/70"
            />
          ))}
        </div>
        <p className="mt-2 text-[13px] text-ink-faint">
          {index.status === 'loading' ? s.loadingTools : s.reading}
        </p>
      </div>
    );
  } else {
    const total = ready.length;
    toolsBlock = (
      <>
        {ranking.eligible === 0 ? (
          <p className="px-4 pt-4 text-sm text-ink-soft sm:px-5">{s.nothingFitsTogether}</p>
        ) : null}
        {onlyKind && onlyGenericTools(ranking, onlyKind.kind) ? (
          <p className="px-4 pt-4 text-sm text-ink-soft sm:px-5">
            {onlyKind.signals.includes('unknown')
              ? s.nothingFitsUnknown
              : s.nothingFits(kindLabel(onlyKind))}
          </p>
        ) : null}
        {ranking.top.length > 0 && !found ? (
          <section className="px-4 pt-4 sm:px-5">
            <Heading>{s.suggested}</Heading>
            <ol className="flex flex-col gap-1.5">{rows(ranking.top, true, total)}</ol>
            <HeavyLegend tools={ranking.top.map((entry) => entry.tool)} />
          </section>
        ) : null}

        {ranking.eligible > ranking.top.length || found ? (
          <section className="px-4 pt-4 sm:px-5">
            <div className="flex h-11 items-center gap-2.5 rounded-lg border border-field bg-canvas px-3 transition-colors duration-(--motion-quick) focus-within:border-accent focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:border-ink-soft">
              <Search aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
              <input
                ref={filterRef}
                type="search"
                aria-label={s.filterLabel}
                placeholder={s.filterPlaceholder(ranking.eligible)}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    frameRef.current
                      ?.querySelector<HTMLElement>('[data-found] [data-row]')
                      ?.click();
                  }
                }}
                className="h-full min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-faint focus-visible:outline-none sm:text-sm"
              />
            </div>
            {found ? (
              found.length > 0 ? (
                <ul data-found="" className="mt-2 flex flex-col">
                  {rows(found, false, total)}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-soft">
                  {s.filterNoMatch(trimmed)}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      closeLauncher();
                      openPalette();
                    }}
                    className="rounded-xs font-medium text-accent-text underline underline-offset-2"
                  >
                    {s.searchAllTools}
                  </button>
                </p>
              )
            ) : (
              <div className="mt-2 flex flex-col">
                {ranking.byIntent.map((group) => (
                  <details
                    key={group.intent}
                    // Folded: the best of them are already above, and a list of
                    // what there is reads faster than the first group spelt out.
                    open={ranking.byIntent.length === 1}
                    className="group/intent border-b border-line last:border-b-0"
                  >
                    <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-1.5 text-sm font-medium text-ink transition-colors duration-(--motion-quick) hover:bg-sunken">
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-ink-faint transition-transform duration-(--motion-quick) group-open/intent:rotate-90"
                      />
                      {s.intent(group.intent)}
                      <span className="text-[13px] font-normal text-ink-faint">
                        {s.groupCount(group.tools.length)}
                      </span>
                    </summary>
                    <ul className="flex flex-col pb-2">{rows(group.tools, false, total)}</ul>
                  </details>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {ranking.blocked.length > 0 && !found ? (
          <section className="px-4 pt-5 sm:px-5">
            <Heading>{s.blockedHeading}</Heading>
            <div className="flex flex-col">
              {blockedGroups(ranking.blocked).map((group) => (
                // One reason can set dozens of tools apart: it is said once, and
                // a long list stays folded under it until it is asked for.
                <details
                  key={group.signal}
                  data-blocked={group.signal}
                  open={group.tools.length <= FOLD_BLOCKED_ABOVE}
                  className="group/blocked border-b border-line last:border-b-0"
                >
                  <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm text-ink transition-colors duration-(--motion-quick) hover:bg-sunken">
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-ink-faint transition-transform duration-(--motion-quick) group-open/blocked:rotate-90"
                    />
                    <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warn" />
                    <span className="min-w-0 flex-1">{s.blockedBy(group.signal)}</span>
                    <span className="shrink-0 text-[13px] text-ink-faint">
                      {s.groupCount(group.tools.length)}
                    </span>
                  </summary>
                  <ul className="flex flex-col pb-2">
                    {group.tools.map((entry) => (
                      <li
                        key={entry.tool.id}
                        className="flex flex-wrap items-center gap-x-4 pr-1 pl-8"
                      >
                        <p className="min-w-0 flex-1 basis-56 py-1 text-sm font-medium text-ink">
                          {entry.tool.action}{' '}
                          <span className="font-normal text-ink-soft">· {entry.tool.title}</span>
                        </p>
                        <p className="flex flex-wrap gap-x-4 text-[13px] font-medium">
                          {entry.blocked?.fix ? (
                            <Link
                              href={hrefFor(entry.blocked.fix)}
                              data-row=""
                              onClick={(event) =>
                                entry.blocked?.fix &&
                                choose(event, entry.blocked.fix, provideFiles(activeKey))
                              }
                              className="inline-flex min-h-11 items-center rounded-xs text-accent-text underline underline-offset-2"
                            >
                              {s.firstStep(entry.blocked.fix.action, entry.blocked.fix.title)}
                            </Link>
                          ) : null}
                          <Link
                            href={hrefFor(entry.tool)}
                            data-row=""
                            aria-label={s.openAnywayIn(entry.tool.title)}
                            onClick={(event) => choose(event, entry.tool, provideFiles(activeKey))}
                            className="inline-flex min-h-11 items-center rounded-xs text-ink-soft underline underline-offset-2 hover:text-ink"
                          >
                            {s.openAnyway}
                          </Link>
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </>
    );
  }

  const textBlock =
    set.text === null ? null : (
      <>
        <section className="px-4 pt-4 sm:px-5">
          <Heading>{s.pastedText}</Heading>
          <pre
            className="max-h-28 overflow-auto rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-[13px] break-words whitespace-pre-wrap text-ink"
            tabIndex={0}
          >
            {set.text.length > 200 ? `${set.text.slice(0, 200)}…` : set.text}
          </pre>
          <p className="mt-1.5 text-[13px] text-ink-soft">
            {s.recognisedAs(textMatches[0]?.signal ?? 'prose')} {s.textCharacters(set.text.length)}.
          </p>
          {textMatches.some((match) => match.signal === 'url') ? (
            <p className="mt-1.5 text-[13px] text-ink-soft">{s.urlNotFetched}</p>
          ) : null}
        </section>
        {index.status === 'error' ? (
          <div className="px-4 pt-4 sm:px-5">
            <p role="alert" className="text-sm text-danger">
              {s.indexFailed}
            </p>
            <Button size="sm" className="mt-2" onClick={index.retry}>
              {s.tryAgain}
            </Button>
          </div>
        ) : null}
        {index.tools ? (
          <section className="px-4 pt-4 sm:px-5">
            <Heading>{s.textTools}</Heading>
            {textTools.length > 0 ? (
              <ol className="flex flex-col gap-1.5">
                {textTools.slice(0, 8).map((tool, position) => (
                  <ToolRow
                    key={tool.id}
                    tool={tool}
                    href={hrefWithToken(toolPath(tool.id), textToken)}
                    // The best three stand out, as they do for a file; the rest are a list.
                    {...(position < 3 ? { rank: position + 1, first: position === 0 } : {})}
                    onChoose={(event) =>
                      choose(event, tool, () => ({
                        items: [],
                        text: fileSetStore.get().text ?? '',
                      }))
                    }
                  />
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-soft">{s.nothingForText}</p>
            )}
          </section>
        ) : null}
        {textFile && textFileRanking && textFileRanking.top.length > 0 ? (
          <section className="px-4 pt-4 sm:px-5">
            <Heading>{s.asAFile(textFile.name)}</Heading>
            <ul className="flex flex-col">
              {textFileRanking.top.map((entry) => (
                <ToolRow
                  key={entry.tool.id}
                  tool={entry.tool}
                  href={hrefWithToken(toolPath(entry.tool.id), textFileToken)}
                  onChoose={(event) =>
                    choose(event, entry.tool, () => ({ items: [{ file: textFile }] }))
                  }
                />
              ))}
            </ul>
          </section>
        ) : null}
      </>
    );

  const head = (
    <header className="flex items-start gap-3 border-b border-line py-2.5 pr-2 pl-4 sm:pr-3 sm:pl-5">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="min-w-0 flex-1 py-1.5 text-base leading-snug font-semibold tracking-tight break-words text-ink focus-visible:outline-none sm:text-lg"
      >
        {title}
      </h2>
      <IconButton
        label={s.close}
        icon={<X aria-hidden="true" />}
        onClick={closeLauncher}
        className="size-11 shrink-0 sm:size-9"
      />
    </header>
  );

  const body = (
    <>
      {set.context ? (
        <p className="px-4 pt-3 text-sm text-ink-soft sm:px-5">
          {set.context.kind === 'took'
            ? s.contextTook(set.context.title, set.context.count)
            : set.context.kind === 'paused'
              ? s.contextPaused(set.context.title)
              : s.contextRefused(set.context.title)}
        </p>
      ) : null}
      {filesBlock}
      {textBlock}
      {controls}
      {undo ? (
        <p className="mx-4 mt-3 flex animate-row items-center justify-between gap-3 rounded-md bg-sunken px-3 py-2 text-sm text-ink sm:mx-5">
          {undo.message}
          <button
            type="button"
            onClick={restore}
            className="-my-2 min-h-11 rounded-xs px-1 font-medium text-accent-text underline underline-offset-2"
          >
            {s.undo}
          </button>
        </p>
      ) : null}
      {reading > 0 && set.items.length > 20 ? (
        <p className="px-4 pt-3 text-[13px] text-ink-faint sm:px-5">
          {s.readingProgress(set.items.length - reading, set.items.length)}
        </p>
      ) : null}
      {subsets.length > 0 ? (
        <div
          role="tablist"
          aria-label={s.subsetsLabel}
          className="flex gap-1.5 overflow-x-auto px-4 pt-4 sm:px-5"
        >
          {subsets.map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={entry.key === activeKey}
              onClick={() => {
                setSubsetKey(entry.key);
                setQuery('');
              }}
              className={cx(
                'h-11 shrink-0 rounded-full border px-4 text-[13px] font-medium whitespace-nowrap transition-colors duration-(--motion-quick) sm:h-9 sm:px-3.5',
                entry.key === activeKey
                  ? 'border-accent-line bg-accent-soft text-ink'
                  : 'border-field bg-surface text-ink-soft hover:bg-sunken hover:text-ink',
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
      ) : null}
      {toolsBlock}
    </>
  );

  const foot = (
    <footer className="flex items-center gap-1.5 border-t border-line bg-sunken/60 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] text-xs text-ink-soft sm:px-5">
      <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-accent-text" />
      <p id={privacyId}>{s.privacy}</p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </footer>
  );

  if (inline) {
    return (
      <section
        ref={frameRef}
        data-launcher=""
        // A region of the page, named by its question like the dialog is.
        aria-label={title}
        aria-describedby={privacyId}
        onKeyDown={onKeyDown}
        // Lands a hero-to-answer gap under the header (the page pads scrolling by more).
        className="mt-3 animate-answer -scroll-mt-3 overflow-hidden rounded-xl border border-line-strong bg-surface text-left shadow-lift"
      >
        {head}
        <div className="pb-4">{body}</div>
        {foot}
      </section>
    );
  }

  return (
    <dialog
      ref={frameRef as RefObject<HTMLDialogElement | null>}
      data-launcher=""
      // Named directly, here and on the sections inside, not by pointing at a
      // heading with aria-labelledby: resolving that reference inside this dialog
      // crashes the Firefox build the tests run in. The words are the same.
      aria-label={title}
      aria-describedby={privacyId}
      onClose={closeLauncher}
      onCancel={(event) => {
        // Escape clears the filter first, and never discards the files.
        if (query) {
          event.preventDefault();
          setQuery('');
        }
      }}
      onClick={(event) => {
        if (event.target === frameRef.current) closeLauncher();
      }}
      onKeyDown={onKeyDown}
      className="fixed inset-0 m-0 mt-auto hidden max-h-[90dvh] w-full max-w-none animate-sheet flex-col overflow-hidden rounded-t-2xl border border-b-0 border-line-strong bg-surface p-0 shadow-pop open:flex sm:mx-auto sm:mt-[7vh] sm:mb-auto sm:max-h-[86vh] sm:w-[min(46rem,calc(100vw-2rem))] sm:animate-rise sm:rounded-xl sm:border-b"
    >
      {/* A sheet under a thumb: the mark that says it came up from below. */}
      <div
        aria-hidden="true"
        className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-strong sm:hidden"
      />
      {head}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">{body}</div>
      {foot}
    </dialog>
  );
}
