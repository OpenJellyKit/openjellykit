'use client';

import { useEffect } from 'react';
import type { FileOffer } from '@/lib/file-entry';
import { give, type Incoming } from './file-inbox';
import { useChromeCode } from './lazy-chrome';
import { isOpenFileShortcut, isTyping } from './palette-shortcut';

const loadRuntime = () => import('./FileLayerRuntime');

/*
 * Written out here, not imported: this script is on every page and each import
 * is a module it would carry. `file-delivery.test.ts` holds them equal to
 * DROP_SURFACE_ID in file-entry-ids.ts and FILE_OFFER_EVENT in lib/file-entry.ts.
 */
const SURFACE_ID = 'file-drop';
const OFFER_EVENT = 'site:file-offer';

function within(event: Event, selector: string): Element | null {
  return event.target instanceof Element ? event.target.closest(selector) : null;
}

/**
 * The listener every page carries for files: a drop anywhere, a paste outside
 * a field, the "Open a file" buttons and Ctrl/Cmd+O.
 *
 * It only captures and passes on. A drop's files have to be taken out of the
 * event before it ends and a picker has to open while the click is still a
 * click, so that much happens here; folders, routing, hand-off and the
 * launcher are in code that loads the first time any of this is used (see
 * FileLayerRuntime). Mounted once in the root layout. The markup it drives is
 * rendered on the server by FileEntry, so its words are not in this script.
 */
export function FileLayer() {
  const code = useChromeCode(loadRuntime);
  const { request } = code;

  useEffect(() => {
    const surface = document.getElementById(SURFACE_ID);
    let fading = 0;

    const take = (incoming: Incoming) => {
      give(incoming);
      request();
    };

    // The file picker behind every "Open a file" button and the shortcut. Made
    // when it is asked for and gone when it has answered: a file input left in
    // every page would be found by anything that looks for "the" file input of
    // a tool, a test included.
    let picker: HTMLInputElement | undefined;
    const pick = () => {
      picker?.remove();
      const input = (picker = document.createElement('input'));
      input.type = 'file';
      input.multiple = input.hidden = true;
      input.onchange = () => {
        take({ files: [...(input.files ?? [])], source: 'picker', find: true });
        input.remove();
      };
      input.oncancel = () => input.remove();
      document.body.append(input);
      input.click();
    };

    // The surface that answers a drag. Dragging fires `dragover` many times a
    // second for as long as the file is over the page, so "no dragover for a
    // moment" is how its end is known: that cannot get stuck the way counting
    // enters and leaves can.
    const show = (on: boolean) => {
      clearTimeout(fading);
      if (!surface) return;
      if (on && surface.hidden) {
        const label = document.querySelector('[data-drop-label]')?.getAttribute('data-drop-label');
        surface.toggleAttribute('data-for-tool', Boolean(label));
        const line = surface.querySelector('[data-drop-tool]');
        if (line) line.textContent = label ?? '';
        // The first sign that files are coming: start loading what will take them.
        request();
      }
      surface.hidden = !on;
      if (on) fading = window.setTimeout(show, 600, false);
    };

    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');

    const onDragOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      show(true);
      surface
        ?.querySelector('[data-drop-find]')
        ?.toggleAttribute('data-over', Boolean(within(event, '[data-drop-find]')));
      // A tool's own drop area keeps its drops; everywhere else is ours.
      if (!within(event, '[data-dropzone]')) event.preventDefault();
    };
    // Leaving the window is a dragleave with nowhere to go. Safari's engine says
    // "nowhere" of every move from one element to the next as well, and follows
    // it at once with a dragover; hiding at once would make the surface flicker
    // and the strip below slip from under the pointer. So it waits a moment.
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget !== null) return;
      clearTimeout(fading);
      fading = window.setTimeout(show, 120, false);
    };
    const onDrop = (event: DragEvent) => {
      show(false);
      const data = event.dataTransfer;
      // A drop something on the page has already taken (a tool's drop area of its
      // own making) is not ours as well: the files would arrive twice.
      if (
        !data ||
        event.defaultPrevented ||
        !carriesFiles(event) ||
        within(event, '[data-dropzone]')
      )
        return;
      event.preventDefault();
      take({
        files: [...data.files],
        entries: [...data.items].map((item) => item.webkitGetAsEntry?.() ?? null),
        source: 'drop',
        find: Boolean(within(event, '[data-drop-find]')),
      });
    };

    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data || event.defaultPrevented || isTyping(event.target)) return;
      const files = [...data.files];
      const text = files.length > 0 ? '' : data.getData('text/plain');
      if (files.length === 0 && !text.trim()) return;
      event.preventDefault();
      take({ files, text, source: 'paste' });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isOpenFileShortcut(event)) return;
      event.preventDefault();
      pick();
    };

    const onClick = (event: MouseEvent) => {
      if (within(event, '[data-file-open]')) pick();
      else if (within(event, '[data-file-paste]')) {
        // Asked for now, while the click still counts as the person's say-so.
        // Refused or not there at all, it comes to nothing, and the file layer says how to paste.
        take({
          clipboard: Promise.resolve(navigator.clipboard?.read?.()).catch(() => null),
          source: 'paste',
          find: true,
        });
      }
    };

    const onOffer = (event: Event) => {
      const offer = (event as CustomEvent<FileOffer>).detail;
      take({ ...offer, files: [...offer.files] });
    };

    // One signal removes every listener, which keeps this script short.
    const off = new AbortController();
    const on = (target: EventTarget, type: string, listener: (event: never) => void) =>
      target.addEventListener(type, listener as EventListener, { signal: off.signal });
    on(document, 'dragover', onDragOver);
    on(document, 'dragleave', onDragLeave);
    on(document, 'drop', onDrop);
    on(document, 'paste', onPaste);
    on(document, 'click', onClick);
    on(window, 'keydown', onKeyDown);
    on(window, OFFER_EVENT, onOffer);
    surface?.setAttribute('data-ready', '');
    // A link that carries a hand-off token brought this page here.
    if (location.hash.startsWith('#h=')) request();
    return () => {
      surface?.removeAttribute('data-ready');
      show(false);
      picker?.remove();
      off.abort();
    };
  }, [request]);

  return code.Component ? <code.Component /> : null;
}
