'use client';

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Kbd, Spinner } from '@/ui/primitives';
import type { PalettePanelHandle, PalettePanelState } from './CommandPalette';
import { isComposing } from './combobox-keys';
import { useChromeCode } from './lazy-chrome';
import type { PaletteLook } from './palette-look';
import { paletteShortcut, takeEarlyPalette } from './palette-shortcut';
import { closePalette, openPalette, paletteReturnsFocus, paletteStore } from './palette-store';

const loadPalette = () => import('./CommandPalette');

const HomeSearch = lazy(() => import('./HomeSearch').then((m) => ({ default: m.HomeSearch })));

/**
 * The not-found page's search field, loaded only where that page is shown.
 *
 * The not-found page belongs to the root layout, so the code of every client
 * component it imports is on every route of the site, which never shows it.
 * Through `lazy` the field is still prerendered into that page's HTML and
 * hydrates in place once its chunk arrives, but only the not-found page asks
 * for the chunk (about 1.1 KB gzip off every other page). It lives in this
 * module, which every route loads already, because a client module of its own
 * would be one more chunk on every route; `next/dynamic` would bring a runtime
 * that costs more than it saves. The home page imports HomeSearch directly.
 */
export function NotFoundSearch(props: ComponentProps<typeof HomeSearch>) {
  return (
    // Shown only on a client-side visit to a missing page, while the chunk loads: the field's
    // own frame and icon, so nothing moves when it arrives.
    <Suspense fallback={<div className={props.look.box}>{props.icon}</div>}>
      <HomeSearch {...props} />
    </Suspense>
  );
}

const IDLE: PalettePanelState = { activeId: undefined, loading: false };

/**
 * The palette's words, from src/strings/site/header.ts. The server layout
 * passes them in, as it does the icons, so the strings table is markup rather
 * than part of the script every page loads.
 */
export type PaletteWords = {
  label: string;
  placeholder: string;
  close: string;
  esc: string;
  couldNotLoad: string;
};

/** The header's search button that is showing at this width, to give focus back to. */
function visibleTrigger(): HTMLElement | null {
  const triggers = document.querySelectorAll<HTMLElement>('[data-palette-trigger]');
  return Array.from(triggers).find((trigger) => trigger.getClientRects().length > 0) ?? null;
}

function canTakeFocusBack(element: HTMLElement | null): element is HTMLElement {
  return !!element && element.isConnected && element.getClientRects().length > 0;
}

/**
 * Mounted once in the layout: owns the shortcuts and the palette's window.
 *
 * The window and its search field are part of every page; only the results
 * (the matching engine, the list and the search index) load on demand, the
 * first time the palette opens. A real field has to exist at once: iPhones
 * raise the keyboard only for a field focused within the tap itself, and
 * whatever someone types while the results are still loading must land in it.
 * So the window is opened and closed by hand, synchronously, by the store
 * listener below, inside the tap or key press that asked for it.
 *
 * How the window moves is CSS (it grows as it opens) and the results panel's
 * business (where it grows from, and the copy that fades when it closes): see
 * CommandPalette.tsx. Nothing here waits for either.
 */
export function PaletteMount({
  searchIcon,
  closeIcon,
  words,
  look,
}: {
  searchIcon: ReactNode;
  closeIcon: ReactNode;
  words: PaletteWords;
  look: PaletteLook;
}) {
  const open = useSyncExternalStore(
    paletteStore.subscribe,
    paletteStore.get,
    paletteStore.getServerSnapshot,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panel = useRef<PalettePanelHandle>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [live, setLive] = useState(IDLE);
  const onState = useCallback((state: PalettePanelState) => setLive(state), []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const input = inputRef.current;
    if (!dialog || !input) return;
    let opener: HTMLElement | null = null;
    // What was typed after an early shortcut, before the page could show the field.
    let typedEarly = '';

    const sync = () => {
      if (paletteStore.get()) {
        if (dialog.open) return;
        const active = document.activeElement;
        opener = active instanceof HTMLElement && active !== document.body ? active : null;
        dialog.showModal();
        input.focus();
        if (typedEarly) setQuery(typedEarly);
        return;
      }
      // Read geometry before dialog.close() invalidates :root scroll-lock and
      // modal inertness across the document.
      const target = paletteReturnsFocus()
        ? canTakeFocusBack(opener)
          ? opener
          : visibleTrigger()
        : null;
      if (dialog.open) dialog.close();
      setQuery('');
      target?.focus({ preventScroll: true });
      opener = null;
    };
    const unsubscribe = paletteStore.subscribe(sync);

    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = paletteShortcut(event);
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut === 'toggle' && paletteStore.get()) closePalette();
      else openPalette();
    };
    window.addEventListener('keydown', onKeyDown);
    // The header's search buttons are server-rendered markup (SearchTrigger).
    const onClick = (event: MouseEvent) => {
      // The palette grows from the button that asked for it.
      const trigger =
        event.target instanceof Element && event.target.closest('[data-palette-trigger]');
      if (trigger) openPalette(trigger);
    };
    document.addEventListener('click', onClick);
    // Attached first, so a key pressed now reaches one listener or the other.
    const early = takeEarlyPalette();
    if (early.open) {
      typedEarly = early.typed;
      openPalette();
      typedEarly = '';
    }
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClick);
      unsubscribe();
    };
  }, []);

  const code = useChromeCode(loadPalette);
  const { request } = code;
  // Each opening loads the results, or tries again after a failed load.
  useEffect(() => {
    if (open) request();
  }, [open, request]);

  // Until the results have loaded, the combobox still needs the list it controls.
  const emptyList = <ul id={listId} role="listbox" aria-label={words.label} hidden />;
  let body: ReactNode = emptyList;
  if (open && code.Component) {
    body = <code.Component ref={panel} listId={listId} query={query} onState={onState} />;
  } else if (open && code.status === 'failed') {
    body = (
      <>
        {emptyList}
        <p role="alert" className={look.error}>
          {words.couldNotLoad}
        </p>
      </>
    );
  }
  const shown = open && code.Component ? live : IDLE;
  const busy = shown.loading || (open && code.status === 'loading');

  return (
    <dialog
      ref={dialogRef}
      aria-label={words.label}
      data-scroll-lock
      onCancel={() => closePalette()}
      // A close event is queued, so it can arrive after a quick reopen; only a
      // window that is still shut means the palette is closed.
      onClose={(event) => {
        if (!event.currentTarget.open) closePalette();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closePalette();
      }}
      className={look.dialog}
    >
      <div className={look.bar}>
        <span className={look.searchIcon}>{searchIcon}</span>
        <input
          ref={inputRef}
          role="combobox"
          aria-label={words.label}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown.activeId}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={words.placeholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (isComposing(event.nativeEvent)) return;
            const results = panel.current;
            let handled = false;
            if (event.key === 'ArrowDown') handled = results?.move(1) ?? true;
            else if (event.key === 'ArrowUp') handled = results?.move(-1) ?? true;
            else if (event.key === 'Home') handled = results?.edge('first') ?? false;
            else if (event.key === 'End') handled = results?.edge('last') ?? false;
            else if (event.key === 'Enter') {
              handled = true;
              results?.choose();
            }
            if (handled) event.preventDefault();
          }}
          className={look.input}
        />
        {busy ? <Spinner /> : null}
        <button
          type="button"
          onClick={() => closePalette()}
          aria-label={words.close}
          className={look.close}
        >
          <span className={look.esc}>
            <Kbd>{words.esc}</Kbd>
          </span>
          <span className={look.closeIcon}>{closeIcon}</span>
        </button>
      </div>
      {body}
    </dialog>
  );
}

const noop = () => () => undefined;

function useModifierLabel(ctrl: string): string {
  return useSyncExternalStore(
    noop,
    () => (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘' : ctrl),
    () => ctrl,
  );
}

/**
 * The Command key's sign on Apple devices, the Ctrl key's name elsewhere: the
 * one part of the header's search button (SearchTrigger) that the server
 * cannot know.
 */
export function ModifierKey({ ctrl }: { ctrl: string }) {
  return <Kbd>{useModifierLabel(ctrl)}</Kbd>;
}
