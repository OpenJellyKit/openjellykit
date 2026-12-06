/**
 * Class lists for PaletteMount, passed from the server layout so they live in
 * HTML rather than the script every page downloads.
 */
export type PaletteLook = {
  dialog: string;
  bar: string;
  searchIcon: string;
  input: string;
  close: string;
  esc: string;
  closeIcon: string;
  error: string;
};

export const PALETTE_LOOK: PaletteLook = {
  dialog:
    'mx-auto mt-[10vh] w-[min(40rem,calc(100vw-1.5rem))] max-w-none origin-top overflow-hidden overscroll-contain rounded-xl border border-line-strong bg-surface p-0 shadow-pop backdrop:animate-fade open:animate-pop-in',
  bar: 'flex items-center gap-3 border-b border-line px-4 focus-within:border-accent',
  searchIcon: 'flex shrink-0 text-ink-faint [&>svg]:size-[1.125rem]',
  input:
    'h-13 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-faint focus-visible:outline-none',
  close:
    'flex shrink-0 items-center justify-center rounded-sm text-ink-faint hover:text-ink touch:-mr-3 touch:size-11 touch:rounded-md',
  esc: 'flex touch:hidden',
  closeIcon: 'hidden touch:flex [&>svg]:size-5',
  error: 'px-4 py-8 text-center text-sm text-danger',
};
