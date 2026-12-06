import type { ReactNode } from 'react';
import { Kbd } from '@/ui/primitives';
import { ModifierKey } from './PaletteMount';

/**
 * The search field look-alike in the header. Opens the palette.
 *
 * Server-rendered markup, like the icon passed in: PaletteMount opens the
 * palette for a click on anything marked `data-palette-trigger`, so the
 * buttons themselves are not part of the script every page loads. Only the
 * modifier key's sign, which the server cannot know, is a client component.
 */
export function SearchTrigger({
  icon,
  label,
  placeholder,
  ctrl,
}: {
  icon: ReactNode;
  label: string;
  placeholder: string;
  /** The Ctrl key's name, shown where the Command key is not. */
  ctrl: string;
}) {
  return (
    <>
      <button
        type="button"
        data-palette-trigger
        aria-keyshortcuts="Control+K Meta+K /"
        className="hidden h-9 w-full max-w-md press items-center gap-2.5 rounded-md border border-field bg-surface px-3 text-left text-sm text-ink-faint inset-shadow-well hover:border-ink-soft hover:text-ink-soft sm:flex"
      >
        <span className="flex shrink-0 [&>svg]:size-4">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{placeholder}</span>
        {/* Shortcut hints mean nothing on a touch screen with no keyboard. */}
        <span aria-hidden="true" className="flex items-center gap-1 touch:hidden">
          <ModifierKey ctrl={ctrl} />
          <Kbd>K</Kbd>
        </span>
      </button>
      <button
        type="button"
        data-palette-trigger
        aria-label={label}
        className="flex size-9 press-small items-center justify-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink sm:hidden [&>svg]:size-[1.125rem]"
      >
        {icon}
      </button>
    </>
  );
}
