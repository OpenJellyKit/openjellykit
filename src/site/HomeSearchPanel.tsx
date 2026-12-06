'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { pageMove, scrollBehavior } from '@/lib/motion-nav';
import { HOME_SEARCH_ID, SEARCH_ANSWER_ID } from './file-entry-ids';
import { optionId, SearchResults, type ResultItem } from './SearchResults';
import { useToolSearch } from './use-tool-search';
import { s } from '@/strings/site/search';

/** What the field needs to know about the list it controls. */
export type HomeSearchPanelState = {
  /** The DOM id of the highlighted option, for aria-activedescendant. */
  activeId: string | undefined;
  loading: boolean;
};

/** What the field can ask the list to do from the keyboard. */
export type HomeSearchPanelHandle = {
  move(delta: number): void;
  choose(): void;
};

/**
 * The results half of the home page search, loaded on first focus. It owns the
 * search engine, the result list and the highlighted option; the field in
 * HomeSearch owns the text and the focus. Drawn under the hero, in the page:
 * the answer is part of the page, not something floating over it.
 */
export default function HomeSearchPanel({
  ref,
  listId,
  query,
  open,
  onState,
}: {
  ref: Ref<HomeSearchPanelHandle>;
  listId: string;
  query: string;
  open: boolean;
  onState: (state: HomeSearchPanelState) => void;
}) {
  const router = useRouter();
  const [cursor, setCursor] = useState({ index: 0, query: '' });
  const { items, status, notice, announcement } = useToolSearch(query, true);

  const trimmed = query.trim();
  const activeIndex =
    cursor.query === query ? Math.min(cursor.index, Math.max(0, items.length - 1)) : 0;

  function choose(item: ResultItem | undefined) {
    if (item?.run) item.run();
    else if (item) router.push(item.href, pageMove());
  }

  useImperativeHandle(ref, () => ({
    move(delta) {
      if (items.length === 0) return;
      setCursor({ index: (activeIndex + delta + items.length) % items.length, query });
    },
    choose() {
      choose(trimmed ? items[activeIndex] : undefined);
    },
  }));

  const activeId = trimmed && items.length > 0 ? optionId(listId, activeIndex) : undefined;
  const loading = status === 'loading';
  useEffect(() => {
    onState({ activeId, loading });
  }, [activeId, loading, onState]);

  // On a phone the keyboard takes the lower half of the screen as soon as the
  // field is focused. The field goes to the top, so that what it finds is seen.
  useEffect(() => {
    if (!open || !window.matchMedia('(max-width: 639px)').matches) return;
    const box = document.getElementById(HOME_SEARCH_ID)?.parentElement;
    if (box && box.getBoundingClientRect().top > 120) {
      box.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    }
  }, [open]);

  // Listed under the hero, outside the field's own box, where a file is answered too.
  const place = document.getElementById(SEARCH_ANSWER_ID);
  if (!place) return null;
  return createPortal(
    <>
      <div
        hidden={!open}
        data-answer="search"
        className="mt-3 animate-answer rounded-xl border border-line-strong bg-surface p-1.5 text-left shadow-lift"
      >
        {trimmed && notice ? (
          <p className="px-3 pt-2.5 text-sm break-words text-ink-soft">{notice}</p>
        ) : null}
        <SearchResults
          listId={listId}
          label={s.matchingTools}
          items={trimmed ? items : []}
          activeIndex={activeIndex}
          onHover={(index) => setCursor({ index, query })}
          onChoose={choose}
        />
        {status === 'error' ? (
          <p role="alert" className="px-4 py-6 text-center text-sm text-danger">
            {s.searchCouldNotLoadInline}
          </p>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {open && status === 'ready' ? announcement : ''}
      </p>
    </>,
    place,
  );
}
