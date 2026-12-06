'use client';

import { FolderOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { offerFiles } from '@/lib/file-entry';
import { moves, readyToMove } from '@/lib/motion-moves';
import { pageMove } from '@/lib/motion-nav';
import { code } from '@/lib/strings';
import { Kbd } from '@/ui/primitives';
import { closePalette, onPaletteLeave, paletteOrigin } from './palette-store';
import { optionId, SearchResults, type ResultItem } from './SearchResults';
import { useToolSearch } from './use-tool-search';
import { s } from '@/strings/site/search';

/** What the palette's field needs to know about the list it controls. */
export type PalettePanelState = {
  /** The DOM id of the highlighted option, for aria-activedescendant. */
  activeId: string | undefined;
  loading: boolean;
};

/** What the field can ask the list to do from the keyboard. Each says whether it acted. */
export type PalettePanelHandle = {
  move(delta: number): boolean;
  edge(which: 'first' | 'last'): boolean;
  choose(): void;
};

/**
 * The results half of the command palette: a search over every tool. Loaded
 * the first time the palette opens (see PaletteMount, which owns the window,
 * the field and the focus), so it costs nothing on first paint.
 */
export default function CommandPalette({
  ref,
  listId,
  query,
  onState,
}: {
  ref: Ref<PalettePanelHandle>;
  listId: string;
  query: string;
  onState: (state: PalettePanelState) => void;
}) {
  const router = useRouter();
  const body = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState({ index: 0, query: '' });

  // How the palette's window moves. It grows from the control that opened it
  // (from its own top edge when that was the keyboard). And closing never
  // waits: the window is shut at once, and a copy of it that cannot be reached
  // fades where it was, in less time than it took to arrive. Not when a result
  // was chosen: then the page is about to change, and one thing moves at a time.
  useLayoutEffect(() => {
    const dialog = body.current?.closest('dialog');
    if (!dialog) return;
    const trigger = paletteOrigin();
    const from =
      trigger?.isConnected && trigger.getClientRects().length > 0
        ? trigger.getBoundingClientRect()
        : null;
    const started = Number(dialog.getAnimations()[0]?.currentTime ?? 0);
    // The very first time, this code arrives after the window has begun to
    // open; moving the origin under an animation in flight would make it jump.
    if (started < 50) {
      dialog.style.transformOrigin = from
        ? code`${from.x + from.width / 2 - dialog.offsetLeft}px ${from.y + from.height / 2 - dialog.offsetTop}px`
        : '';
    }
    readyToMove();
    onPaletteLeave((returnsFocus) => {
      if (returnsFocus && dialog.open) {
        moves()?.fadeAway(dialog, dialog.getBoundingClientRect(), { shrink: true });
      }
    });
    return () => {
      onPaletteLeave(null);
      dialog.style.transformOrigin = '';
    };
  }, []);
  const { items, status, notice, announcement } = useToolSearch(query, true);
  const activeIndex =
    cursor.query === query ? Math.min(cursor.index, Math.max(0, items.length - 1)) : 0;

  function choose(item: ResultItem | undefined) {
    if (!item) return;
    if (item.run) {
      item.run();
      return;
    }
    // The page is about to change: that is the one thing that should move.
    closePalette({ returnFocus: false });
    router.push(item.href, pageMove());
  }

  useImperativeHandle(ref, () => ({
    move(delta) {
      if (items.length > 0) {
        setCursor({ index: (activeIndex + delta + items.length) % items.length, query });
      }
      return true;
    },
    edge(which) {
      if (items.length === 0) return false;
      setCursor({ index: which === 'first' ? 0 : items.length - 1, query });
      return true;
    },
    choose() {
      choose(items[activeIndex]);
    },
  }));

  const activeId = items.length > 0 ? optionId(listId, activeIndex) : undefined;
  const loading = status === 'loading';
  // A category answer can hold no tool rows; the announcement still counts it as a result.
  const count = query.trim() && status === 'ready' ? announcement : '';
  useEffect(() => {
    onState({ activeId, loading });
  }, [activeId, loading, onState]);

  return (
    <>
      {/* Contained, so scrolling past the end of the list does not scroll the page. */}
      <div
        ref={body}
        className="max-h-[min(60vh,26rem)] overflow-y-auto overscroll-contain px-1.5 pb-1.5"
      >
        {query.trim() ? null : (
          // The first command: someone holding a file starts here, not with a name.
          // Its own input, because the page's is out of reach behind a modal dialog.
          <label className="mt-1.5 flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2.5 text-sm font-medium text-ink hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent">
            <FolderOpen aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
            <span>{s.openAFile}</span>
            <input
              type="file"
              multiple
              className="sr-only"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                if (files.length === 0) return;
                // The launcher is about to open: one thing moves at a time, so
                // the palette goes without its fade.
                onPaletteLeave(null);
                closePalette();
                offerFiles({ files, source: 'picker', find: true });
              }}
            />
          </label>
        )}
        {query.trim() && notice ? (
          <p className="px-3 pt-3 text-sm break-words text-ink-soft">{notice}</p>
        ) : null}
        <SearchResults
          listId={listId}
          label={s.searchResults}
          items={items}
          activeIndex={activeIndex}
          onHover={(index) => setCursor({ index, query })}
          onChoose={choose}
        />
        {status === 'error' ? (
          <p role="alert" className="px-4 py-8 text-center text-sm text-danger">
            {s.searchCouldNotLoad}
          </p>
        ) : null}
      </div>

      {/* Keyboard hints: not on narrow screens, nor on touch screens with no keyboard. */}
      <div className="flex items-center gap-4 border-t border-line bg-sunken/60 px-4 py-2 text-xs text-ink-faint max-sm:hidden touch:hidden">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          <span>{s.toMove}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>↵</Kbd>
          <span>{s.toOpen}</span>
        </span>
        <span aria-hidden="true" className="ml-auto">
          {count}
        </span>
      </div>
      {/* Outside the hint row, which is hidden on phones, so the count is always announced. */}
      <p role="status" className="sr-only">
        {count}
      </p>
    </>
  );
}
