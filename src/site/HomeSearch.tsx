'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Spinner } from '@/ui/primitives';
import { isComposing } from './combobox-keys';
import { FILE_ANSWER_EVENT, HOME_SEARCH_ID } from './file-entry-ids';
import type { HomeSearchLook, HomeSearchWords } from './home-search-words';
import type { HomeSearchPanelHandle, HomeSearchPanelState } from './HomeSearchPanel';
import { useChromeCode } from './lazy-chrome';

const loadPanel = () => import('./HomeSearchPanel');

/**
 * Stands in for the panel when its code could not load, so the page stays
 * usable and says what happened. The next focus tries the import again.
 */
function SearchUnavailable({
  listId,
  open,
  words,
  look,
}: {
  listId: string;
  open: boolean;
  words: HomeSearchWords;
  look: HomeSearchLook;
}) {
  return (
    <div hidden={!open} className={look.unavailable}>
      <ul id={listId} role="listbox" aria-label={words.matchingTools} />
      {open ? (
        <p role="alert" className={look.notice}>
          {words.couldNotLoad}
        </p>
      ) : null}
    </div>
  );
}

const IDLE: HomeSearchPanelState = { activeId: undefined, loading: false };

/**
 * The field in the home page's hero: type and the tools appear right under
 * the hero, in the page, where a dropped file is answered too.
 *
 * Only the field itself is part of the page. The matching engine, the result
 * list and the search index all load the first time the field is focused (see
 * HomeSearchPanel, which also puts the results in their place under the hero),
 * so a visitor who never searches never downloads them. What the field says
 * and how it is drawn are props from the server too, so neither is in the
 * script. The not-found page shows it too, through NotFoundSearch (in
 * PaletteMount.tsx), which keeps this code off the routes that never show it.
 */
export function HomeSearch({
  words,
  look,
  icon,
  clearIcon,
}: {
  words: HomeSearchWords;
  look: HomeSearchLook;
  /** Already wrapped and sized by the server. */
  icon: ReactNode;
  clearIcon: ReactNode;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HomeSearchPanelHandle>(null);
  const [query, setQuery] = useState('');
  const code = useChromeCode(loadPanel);
  const { request } = code;
  const [live, setLive] = useState(IDLE);

  useEffect(() => {
    // One answer at a time: when a file is answered under the hero, the query makes way.
    const clear = () => setQuery('');
    window.addEventListener(FILE_ANSWER_EVENT, clear);
    // A search engine's "search this site" box arrives with the query in the address.
    const initial = new URLSearchParams(window.location.search).get('q')?.trim();
    if (initial) {
      request();
      queueMicrotask(() => setQuery(initial));
    }
    return () => window.removeEventListener(FILE_ANSWER_EVENT, clear);
  }, [request]);

  const open = query.trim().length > 0;

  return (
    <div className={look.box}>
      {icon}
      <input
        ref={input}
        id={HOME_SEARCH_ID}
        role="combobox"
        aria-label={words.label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? live.activeId : undefined}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="go"
        placeholder={words.placeholder}
        value={query}
        onChange={(event) => {
          request();
          setQuery(event.target.value);
        }}
        onFocus={request}
        onKeyDown={(event) => {
          if (isComposing(event.nativeEvent)) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            panel.current?.move(1);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            panel.current?.move(-1);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            panel.current?.choose();
          } else if (event.key === 'Escape' && query) {
            event.preventDefault();
            setQuery('');
          }
        }}
        className={look.input}
      />
      {live.loading && open ? <Spinner /> : null}
      {open ? (
        <button
          type="button"
          aria-label={words.clear}
          onClick={() => {
            setQuery('');
            input.current?.focus();
          }}
          className={look.clear}
        >
          {clearIcon}
        </button>
      ) : null}

      {code.Component ? (
        <code.Component ref={panel} listId={listId} query={query} open={open} onState={setLive} />
      ) : code.status === 'failed' ? (
        <SearchUnavailable listId={listId} open={open} words={words} look={look} />
      ) : (
        // Until the panel has loaded, the combobox still needs the list it controls.
        <ul id={listId} role="listbox" aria-label={words.matchingTools} hidden />
      )}
    </div>
  );
}
