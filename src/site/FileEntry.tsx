import type { CSSProperties } from 'react';
import { cx } from '@/lib/cx';
import { DROP_SURFACE_ID, FILE_TRAY_ID } from './file-entry-ids';
import { FolderOpen, ShieldCheck } from './icons';
import { kindTabs } from './kind-tabs';
import { allTools } from './registry';
import { s } from '@/strings/site/file-entry';

/*
 * The parts of the file entry points that are plain HTML. They are rendered
 * on the server and switched on by FileLayer, which finds them by id and by
 * data attribute: `data-file-open` opens the picker, `data-file-paste` reads
 * the clipboard. A page can so offer "Choose a file" anywhere without shipping
 * a component for it.
 *
 * What is said while a file is held over the window is here too, in two
 * elements wherever a drop target shows it: `data-drop-kind` ("Drop it here.")
 * and `data-drop-hint`. Once the file layer has loaded it rewrites them with
 * what is being held ("A PDF.", "Drop it to see what you can do.") and marks
 * the matching `data-kind-tab`.
 */

const TABS = kindTabs(allTools.map((tool) => tool.accepts?.kinds ?? []));

/**
 * The index tabs of a drop target. Decoration: the families they name are in
 * the page's copy, and which files a tool takes is said by the tool.
 */
export function KindTabs({ limit, className }: { limit?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx('pointer-events-none flex h-6 items-end gap-1 overflow-hidden', className)}
    >
      {TABS.slice(0, limit).map((tab) => (
        <span
          key={tab.family}
          data-kind-tab={tab.family}
          style={{ '--hue': tab.hue } as CSSProperties}
          className="kind-tab"
        >
          <span className="cat-dot size-1.5 rounded-full" />
          {s.kindTab(tab.family)}
        </span>
      ))}
    </div>
  );
}

/**
 * Rendered once, in the root layout: the surface that covers the window while
 * a file is dragged over it. It is decoration for an action no keyboard or
 * screen reader can perform, so it is hidden from them; they have the "Open a
 * file" buttons and paste.
 *
 * On the home page the hero is the drop target, and answers the drag itself:
 * there this surface is only a frame around the window and a line at its foot,
 * for when the hero has been scrolled out of sight.
 */
export function FileEntrySurface() {
  return (
    <div
      id={DROP_SURFACE_ID}
      hidden
      aria-hidden="true"
      className="group pointer-events-none fixed inset-0 z-40 flex animate-fade flex-col items-center justify-center bg-canvas/90 p-6 text-center backdrop-blur-sm on-home:bg-transparent on-home:backdrop-blur-none"
    >
      <div className="absolute inset-2.5 rounded-2xl border-2 border-dashed border-accent sm:inset-3" />
      <div className="relative w-full max-w-md animate-answer on-home:hidden">
        <KindTabs limit={5} className="absolute inset-x-5 bottom-full" />
        <div className="rounded-xl border border-accent-line bg-surface px-6 py-7 shadow-pop">
          <p
            data-drop-kind=""
            className="text-2xl font-semibold tracking-tight text-ink group-data-for-tool:hidden sm:text-[1.75rem]"
          >
            {s.dropHere}
          </p>
          <p
            data-drop-tool=""
            className="hidden text-2xl font-semibold tracking-tight text-ink group-data-for-tool:block sm:text-[1.75rem]"
          />
          <p
            data-drop-hint=""
            className="mt-1.5 text-[15px] text-ink-soft group-data-for-tool:hidden"
          >
            {s.dropHint}
          </p>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-[13px] text-ink-faint">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
            {s.staysHere}
          </p>
        </div>
      </div>
      <p className="absolute inset-x-6 bottom-7 mx-auto hidden w-fit items-center gap-1.5 rounded-full border border-accent-line bg-surface px-4 py-2 text-[13px] font-medium text-ink shadow-pop on-home:flex">
        <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-accent-text" />
        {s.dropAnywhere}
      </p>
      <div
        data-drop-find=""
        className="pointer-events-auto absolute inset-x-2.5 bottom-2.5 hidden h-28 items-center justify-center rounded-b-2xl border-t-2 border-dashed border-accent bg-surface px-4 text-[15px] font-medium text-ink-soft transition-colors duration-(--motion-quick) group-data-for-tool:flex data-over:bg-accent-soft data-over:text-ink sm:inset-x-3 sm:bottom-3"
      >
        {s.dropHereToFind}
      </div>
    </div>
  );
}

/**
 * The header's button, and the place beside it where the file layer shows
 * how many files are waiting. Icon only below the large breakpoint, where the
 * row is tight.
 */
export function OpenFileButton({ className }: { className?: string }) {
  return (
    <>
      <span id={FILE_TRAY_ID} className="flex shrink-0 empty:hidden" />
      <button
        type="button"
        data-file-open=""
        aria-keyshortcuts="Control+O Meta+O"
        className={cx(
          'flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-ink-soft shade hover:bg-sunken hover:text-ink',
          className,
        )}
      >
        <FolderOpen aria-hidden="true" className="size-4" />
        <span className="max-lg:sr-only">{s.openAFile}</span>
      </button>
    </>
  );
}
