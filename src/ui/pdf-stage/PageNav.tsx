'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '../Button';
import { s } from '@/strings/ui/pdf-stage';

export type PageNavProps = {
  /** One-based. */
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  /** How many boxes the page on show holds, said beside its number when there are any. */
  marksHere?: number;
  disabled?: boolean;
};

/**
 * Previous, "Page 2 of 5", Next. The page indicator is a live region, so a
 * move made with either button is announced; the buttons stop at the ends.
 */
export function PageNav({ page, pageCount, onPage, marksHere = 0, disabled }: PageNavProps) {
  return (
    <nav aria-label={s.pages} className="flex items-center gap-1">
      <IconButton
        label={s.previousPage}
        icon={<ChevronLeft aria-hidden="true" />}
        disabled={disabled || page <= 1}
        onClick={() => onPage(page - 1)}
      />
      <p
        role="status"
        className="min-w-0 px-1 text-center font-mono text-2xs text-ink-soft tabular"
      >
        <span data-page-indicator="">{s.pageOf(page, pageCount)}</span>
        {marksHere > 0 ? (
          // On a phone the header has room for the page number or the count, not both.
          <span className="text-ink-faint max-sm:hidden"> · {s.marksOnPage(marksHere)}</span>
        ) : null}
      </p>
      <IconButton
        label={s.nextPage}
        icon={<ChevronRight aria-hidden="true" />}
        disabled={disabled || page >= pageCount}
        onClick={() => onPage(page + 1)}
      />
    </nav>
  );
}
