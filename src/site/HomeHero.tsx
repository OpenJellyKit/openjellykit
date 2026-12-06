import type { CSSProperties } from 'react';
import { cx } from '@/lib/cx';
import { buttonClass } from '@/ui/Button';
import { Kbd } from '@/ui/primitives';
import { KindTabs } from './FileEntry';
import { FILE_ANSWER_ID, SEARCH_ANSWER_ID } from './file-entry-ids';
import { HOME_SEARCH_ICON_CLASS, HOME_SEARCH_LOOK, homeSearchWords } from './home-search-words';
import { HomeSearch } from './HomeSearch';
import { ArrowDown, ClipboardPaste, FolderOpen, Search, ShieldCheck, X } from './icons';
import { familyHue } from './kind-tabs';
import { ModifierKey } from './PaletteMount';
import { FILE_FORMATS, PASTE_FORMATS, s } from '@/strings/site/file-entry';
import { s as header } from '@/strings/site/header';

/** How the held-file words and the invitation are set: the same size, one in the place of the other. */
const TITLE_CLASS = 'text-[1.75rem] leading-[1.15] font-semibold tracking-tight sm:text-4xl';
const HINT_CLASS = 'mt-1.5 text-[15px] sm:text-base';
const SHEET_CLASS =
  'absolute inset-0 rounded-md border border-line-strong cat-tint shadow-lift transition-transform duration-(--motion-short) ease-(--motion-enter)';

/**
 * The drop mark: three sheets held in a fan, the front one saying "down here".
 * The two behind wear the colours of the first two index tabs, so the mark and
 * the tabs read as one thing: many kinds of file, one place to put them.
 */
function DropMark() {
  return (
    <span aria-hidden="true" className="relative block h-12 w-10 sm:h-14 sm:w-12">
      <span
        style={{ '--hue': familyHue('pdf') } as CSSProperties}
        className={cx(
          SHEET_CLASS,
          '-translate-x-3 -rotate-12 dragging:-translate-x-5 dragging:-rotate-[20deg]',
        )}
      />
      <span
        style={{ '--hue': familyHue('image') } as CSSProperties}
        className={cx(
          SHEET_CLASS,
          'translate-x-3 rotate-12 dragging:translate-x-5 dragging:rotate-[20deg]',
        )}
      />
      <span className="absolute inset-0 flex items-center justify-center rounded-md border border-line-strong bg-surface text-accent-text shadow-raise inset-shadow-lit transition-transform duration-(--motion-short) ease-(--motion-enter) dragging:-translate-y-1.5">
        <ArrowDown className="size-5 sm:size-6" />
      </span>
    </span>
  );
}

/** One short list of formats, named for what it is a list of. */
function Formats({ label, formats }: { label: string; formats: readonly string[] }) {
  return (
    <li className="flex flex-wrap items-center justify-center gap-1">
      <span className="mr-1 text-[13px] text-ink-soft">{label}</span>
      {formats.map((format) => (
        <span
          key={format}
          className="rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-2xs tracking-wide text-ink-soft shadow-lift"
        >
          {format}
        </span>
      ))}
    </li>
  );
}

/**
 * The first thing the site says and the first thing a person can do: one
 * surface that takes a dropped file, pasted text and a typed query, and
 * answers each in the same place, right underneath, without leaving the page.
 *
 * It is drawn as what it is. A dashed well is where a file goes; the index
 * tabs along its top and the formats inside say how many kinds it takes, files
 * and pasted text alike; the two ways in that need no drag are the buttons;
 * and the search field is docked under the well, in the same card.
 *
 * All of it is HTML from the server. The field is the only part that hydrates;
 * the buttons are switched on by the file listener every page carries, and the
 * way it rises to meet a dragged file is CSS (the `dragging` variant). What
 * answers (the search panel, the file launcher) loads on first use.
 */
export function HomeHero({ toolCount }: { toolCount: number }) {
  return (
    <div data-hero="">
      <div className="relative">
        <KindTabs className="absolute inset-x-3 bottom-full flex-wrap-reverse content-start justify-center gap-y-4 sm:inset-x-6" />
        <div
          data-hero-card=""
          className="relative rounded-2xl border border-line-strong bg-surface p-2 shadow-raise inset-shadow-lit transition-transform duration-(--motion-short) ease-(--motion-enter) sm:p-2.5 dragging:scale-[1.015]"
        >
          <div
            data-drop-well=""
            className="well-wash relative rounded-lg border-2 border-dashed border-accent-line"
          >
            {/* The ring and the wash that say "here": faded in, so nothing is laid out again. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-0.5 rounded-lg border-2 border-accent bg-accent-soft opacity-0 transition-opacity duration-(--motion-short) dragging:opacity-100"
            />
            <div className="relative flex flex-col items-center px-3 pt-5 pb-4 text-center sm:px-8 sm:pt-8 sm:pb-6">
              <DropMark />
              <div className="relative mt-4 w-full">
                <div className="transition-opacity duration-(--motion-quick) dragging:opacity-0">
                  <p className={cx(TITLE_CLASS, 'text-ink')}>
                    <span className="touch:hidden">{s.invitation}</span>
                    <span className="hidden touch:inline">{s.invitationTouch}</span>
                  </p>
                  <p className={cx(HINT_CLASS, 'text-ink-soft')}>{s.figureItOut}</p>
                </div>
                {/* Said in the same place while a file is held over the window. For a
                    pointer only, like the drag itself, so it is hidden from the rest. */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 opacity-0 transition-opacity duration-(--motion-short) dragging:opacity-100"
                >
                  <p data-drop-kind="" className={cx(TITLE_CLASS, 'truncate text-accent-text')}>
                    {s.dropHere}
                  </p>
                  <p data-drop-hint="" className={cx(HINT_CLASS, 'text-ink')}>
                    {s.dropHint}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex w-full flex-col items-center gap-3 transition-opacity duration-(--motion-short) sm:mt-5 sm:gap-4 dragging:opacity-40">
                <div className="flex w-full flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    data-file-open=""
                    className={buttonClass('primary', 'lg', 'max-sm:flex-1')}
                  >
                    <FolderOpen aria-hidden="true" className="-ml-0.5 size-4" />
                    <span>{s.chooseAFile}</span>
                  </button>
                  <button
                    type="button"
                    data-file-paste=""
                    title={s.pasteFromClipboard}
                    aria-keyshortcuts="Control+V Meta+V"
                    className={buttonClass('secondary', 'lg')}
                  >
                    <ClipboardPaste aria-hidden="true" className="-ml-0.5 size-4" />
                    <span>{s.paste}</span>
                    {/* The shortcut means nothing on a touch screen with no keyboard. */}
                    <span
                      aria-hidden="true"
                      className="ml-1 flex items-center gap-0.5 touch:hidden"
                    >
                      <ModifierKey ctrl={header.ctrl} />
                      <Kbd>V</Kbd>
                    </span>
                  </button>
                </div>
                <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                  <Formats label={s.formatsFiles} formats={FILE_FORMATS} />
                  <Formats label={s.formatsPaste} formats={PASTE_FORMATS} />
                </ul>
                <p className="flex items-start gap-1.5 text-left text-[13px] text-ink-soft">
                  <ShieldCheck
                    aria-hidden="true"
                    className="mt-px size-4 shrink-0 text-accent-text"
                  />
                  <span>{s.filesStay}</span>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-2 transition-opacity duration-(--motion-short) sm:mt-2.5 dragging:opacity-40">
            <HomeSearch
              words={{ ...homeSearchWords(toolCount), placeholder: s.orSearchTools(toolCount) }}
              look={HOME_SEARCH_LOOK}
              icon={
                <span className={HOME_SEARCH_ICON_CLASS}>
                  <Search aria-hidden="true" />
                </span>
              }
              clearIcon={<X aria-hidden="true" />}
            />
          </div>
        </div>
      </div>

      {/* One place for the answer: tools for a query, or a file and what fits it. */}
      <div id={SEARCH_ANSWER_ID} />
      <div id={FILE_ANSWER_ID} />
    </div>
  );
}
