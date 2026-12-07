'use client';

import {
  ArrowDownUp,
  CopyPlus,
  Eye,
  EyeOff,
  FilePlus2,
  ListRestart,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  Undo2,
  Undo,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import {
  duplicateEntries,
  insertBlank,
  livePages,
  removeEntries,
  restoreAll,
  restoreEntries,
  reverseEntries,
  selectAll,
  selectNone,
  selectParity,
  selectTyped,
  selectedPages,
  sortToOriginal,
  toggleSplit,
  turnEntries,
  type PageEntry,
  type PageList,
} from '@/engines/pdf-pages';
import { cx } from '@/lib/cx';
import { describeError } from '@/lib/errors';
import { Button, buttonClass } from '../Button';
import { Segmented, TextInput } from '../controls';
import { MAX_GRID_PAGES, type PageDesk } from './desk';
import type { GridSize, PageFeatures } from './PageGrid';
import { s } from '@/strings/ui/pdf-pages';

type BarProps = {
  desk: PageDesk;
  features: PageFeatures;
  hideRemoved: boolean;
  announce: (message: string) => void;
};

/** A toolbar button: an icon, with its name beside it where there is room. */
function Act({
  label,
  icon,
  onClick,
  disabled,
  bare,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** Never show the name beside the icon: for the arrows everybody knows. */
  bare?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={buttonClass(
        'ghost',
        'sm',
        // Positioned, so the hidden name stays inside the button: left to an ancestor, it would
        // sit outside the row that scrolls on a phone and widen the page.
        'relative h-9 min-w-9 px-2 pointer-coarse:h-11 pointer-coarse:min-w-11 [&>svg]:size-4',
      )}
    >
      {icon}
      <span className={bare ? 'sr-only' : 'max-xl:sr-only'}>{label}</span>
    </button>
  );
}

export type SelectionBarProps = BarProps & {
  size: GridSize;
  onSize: (size: GridSize) => void;
  onHideRemoved: (hide: boolean) => void;
};

/**
 * Choosing pages without pointing at them: all, none, odd, even, or a typed
 * range read by the same parser as the range tools. Also where the thumbnail
 * size is set and deleted pages are hidden.
 */
export function SelectionBar({
  desk,
  features,
  hideRemoved,
  announce,
  size,
  onSize,
  onHideRemoved,
}: SelectionBarProps) {
  const mark = features.tap === 'mark';
  const scope = hideRemoved ? 'live' : 'all';
  const [range, setRange] = useState('');
  const [rangeError, setRangeError] = useState<string>();
  const removedCount = desk.list.pages.length - livePages(desk.list).length;

  function choose(change: (list: PageList) => PageList) {
    const next = change(desk.list);
    desk.apply(() => next);
    announce(next.selected.size > 0 ? s.selectedCount(next.selected.size) : s.selectionCleared);
  }

  function applyRange(event: FormEvent) {
    event.preventDefault();
    try {
      if (mark) {
        const picked = selectTyped(desk.list, range, 'original');
        const ids = [...picked.selected];
        desk.apply((list) => removeEntries(list, ids));
        announce(s.deletedCount(ids.length));
      } else {
        choose((list) => selectTyped(list, range, 'position'));
      }
      setRangeError(undefined);
      setRange('');
    } catch (error) {
      const { message, detail } = describeError(error);
      setRangeError([message, detail].filter(Boolean).join(' '));
    }
  }

  const quick = 'h-9 pointer-coarse:h-11';
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <form onSubmit={applyRange} className="flex min-w-0 items-end gap-2" noValidate>
        <TextInput
          label={mark ? s.rangeLabelMark : s.rangeLabel}
          value={range}
          onChange={(value) => {
            setRange(value);
            setRangeError(undefined);
          }}
          placeholder={s.rangePlaceholder}
          error={rangeError}
          mono
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="w-44 max-w-full"
        />
        <Button type="submit" className={cx(quick, rangeError && 'self-center')}>
          {mark ? s.rangeApplyMark : s.rangeApply}
        </Button>
      </form>
      {mark ? null : (
        <div role="group" aria-label={s.selectGroup} className="flex flex-wrap gap-1.5">
          <Button
            className={quick}
            aria-label={s.selectAllName}
            onClick={() => choose((list) => selectAll(list, scope))}
          >
            {s.selectAll}
          </Button>
          <Button
            className={quick}
            aria-label={s.selectOddName}
            onClick={() => choose((list) => selectParity(list, 'odd'))}
          >
            {s.selectOdd}
          </Button>
          <Button
            className={quick}
            aria-label={s.selectEvenName}
            onClick={() => choose((list) => selectParity(list, 'even'))}
          >
            {s.selectEven}
          </Button>
          <Button
            className={quick}
            aria-label={s.selectNoneName}
            disabled={desk.list.selected.size === 0}
            onClick={() => choose(selectNone)}
          >
            {s.selectNone}
          </Button>
        </div>
      )}
      <div className="ml-auto flex flex-wrap items-end gap-x-4 gap-y-3">
        {removedCount > 0 ? (
          <Button
            className={quick}
            aria-pressed={hideRemoved}
            icon={hideRemoved ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
            onClick={() => onHideRemoved(!hideRemoved)}
          >
            {hideRemoved ? s.showDeleted(removedCount) : s.hideDeleted(removedCount)}
          </Button>
        ) : null}
        <Segmented
          label={s.thumbnailSize}
          value={size}
          onChange={onSize}
          options={[
            { value: 'sm', label: s.sizeSmall },
            { value: 'md', label: s.sizeMedium },
            { value: 'lg', label: s.sizeLarge },
          ]}
          className="max-sm:hidden"
        />
      </div>
    </div>
  );
}

/**
 * What can be done to the selected pages, with how many there are. It stays
 * in view while the grid scrolls: under the site header on wide screens, at
 * the bottom of the screen on a phone, where a thumb reaches it.
 */
export function ActionBar({ desk, features, hideRemoved, announce }: BarProps) {
  const { list } = desk;
  const mark = features.tap === 'mark';
  const scope = hideRemoved ? 'live' : 'all';
  const chosen: PageEntry[] = mark ? [] : selectedPages(list, scope);
  const ids = chosen.map((page) => page.id);
  const kept = chosen.filter((page) => !page.removed);
  const keptIds = kept.map((page) => page.id);
  const gone = chosen.filter((page) => page.removed);
  const live = livePages(list);
  const removedCount = list.pages.length - live.length;
  const none = chosen.length === 0;
  const full = list.pages.length >= MAX_GRID_PAGES;
  const everySplit = kept.length > 0 && kept.every((page) => page.splitBefore);

  function act(change: (list: PageList) => PageList, message: string) {
    desk.apply(change);
    announce(message);
  }

  async function addBlank() {
    if (full) {
      announce(s.tooManyPagesNow(MAX_GRID_PAGES));
      return;
    }
    // After the last selected page, or at the end; in the size of the page it follows.
    const after = kept.at(-1);
    const at = after ? list.pages.findIndex((page) => page.id === after.id) : -1;
    const before = at < 0 ? null : (list.pages[at + 1]?.id ?? null);
    const model = after ?? live.at(-1);
    const source = desk.sources.find((entry) => entry.id === model?.source) ?? desk.sources[0];
    let base = model?.blank ?? source?.firstPage ?? { width: 612, height: 792 };
    const pdf = model?.source ? desk.reader(model.source) : undefined;
    if (pdf && model) {
      try {
        const page = await pdf.getPage(model.pageIndex + 1);
        try {
          const { width, height } = page.getViewport({ scale: 1 });
          base = { width, height };
        } finally {
          page.cleanup();
        }
      } catch {
        // A page that cannot be read still has the size of its file's first page.
      }
    }
    const sideways = model?.rotation === 90 || model?.rotation === 270;
    const size = sideways ? { width: base.height, height: base.width } : base;
    act((current) => insertBlank(current, before, size), s.blankAdded);
  }

  return (
    <div
      role="group"
      aria-label={s.actionsGroup}
      data-page-actions
      className={cx(
        'z-20 flex items-center gap-1 border-line bg-canvas/95 px-2 py-1.5 backdrop-blur-sm',
        'max-sm:sticky max-sm:bottom-0 max-sm:order-last max-sm:rounded-b-lg max-sm:border-t max-sm:pb-[max(0.375rem,env(safe-area-inset-bottom))]',
        'sm:sticky sm:top-14 sm:rounded-t-lg sm:border-b',
      )}
    >
      <p className="shrink-0 px-1 font-mono text-xs text-ink-soft tabular" data-page-summary>
        {none ? s.pagesSummary(live.length, list.pages.length) : s.selectionSummary(chosen.length)}
      </p>
      <div className="flex min-w-0 flex-1 scrollbar-slim items-center gap-0.5 overflow-x-auto overscroll-x-contain sm:flex-wrap sm:justify-end sm:overflow-visible">
        {features.rotate ? (
          <>
            <Act
              label={s.rotateLeft}
              bare
              icon={<RotateCcw aria-hidden="true" />}
              disabled={none}
              onClick={() =>
                act((current) => turnEntries(current, ids, -90), s.turnedCount(ids.length, false))
              }
            />
            <Act
              label={s.rotateRight}
              bare
              icon={<RotateCw aria-hidden="true" />}
              disabled={none}
              onClick={() =>
                act((current) => turnEntries(current, ids, 90), s.turnedCount(ids.length, true))
              }
            />
          </>
        ) : null}
        {features.remove && !mark ? (
          <>
            <Act
              label={s.remove}
              icon={<Trash2 aria-hidden="true" />}
              disabled={kept.length === 0}
              onClick={() =>
                act((current) => removeEntries(current, keptIds), s.deletedCount(kept.length))
              }
            />
            {gone.length > 0 ? (
              <Act
                label={s.restore}
                icon={<Undo aria-hidden="true" />}
                onClick={() =>
                  act(
                    (current) =>
                      restoreEntries(
                        current,
                        gone.map((page) => page.id),
                      ),
                    s.restoredCount(gone.length),
                  )
                }
              />
            ) : null}
          </>
        ) : null}
        {mark && removedCount > 0 ? (
          <Act
            label={s.restoreAll}
            icon={<Undo aria-hidden="true" />}
            onClick={() => act(restoreAll, s.restoredCount(removedCount))}
          />
        ) : null}
        {features.duplicate ? (
          <Act
            label={s.duplicate}
            icon={<CopyPlus aria-hidden="true" />}
            disabled={kept.length === 0 || list.pages.length + kept.length > MAX_GRID_PAGES}
            onClick={() =>
              act((current) => duplicateEntries(current, keptIds), s.duplicatedCount(kept.length))
            }
          />
        ) : null}
        {features.blank ? (
          <Act
            label={s.addBlank}
            icon={<FilePlus2 aria-hidden="true" />}
            onClick={() => void addBlank()}
          />
        ) : null}
        {features.split ? (
          <Act
            label={everySplit ? s.unsplit : s.split}
            icon={<Scissors aria-hidden="true" />}
            disabled={kept.length === 0}
            onClick={() =>
              act(
                (current) => toggleSplit(current, keptIds),
                everySplit ? s.splitCleared : s.splitSet(kept.length),
              )
            }
          />
        ) : null}
        {features.reorder && !mark ? (
          <>
            <Act
              label={s.reverse}
              icon={<ArrowDownUp aria-hidden="true" />}
              disabled={live.length < 2}
              onClick={() =>
                act(
                  (current) =>
                    reverseEntries(
                      current,
                      (kept.length > 1 ? kept : livePages(current)).map((page) => page.id),
                    ),
                  s.reversed,
                )
              }
            />
            <Act
              label={s.original}
              icon={<ListRestart aria-hidden="true" />}
              disabled={sortToOriginal(list) === list}
              onClick={() => act(sortToOriginal, s.backToOriginal)}
            />
          </>
        ) : null}
        <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-line" />
        <Act
          label={s.undo}
          bare
          icon={<Undo2 aria-hidden="true" />}
          disabled={!desk.canUndo}
          onClick={() => {
            desk.undo();
            announce(s.undone);
          }}
        />
        <Act
          label={s.redo}
          bare
          icon={<Redo2 aria-hidden="true" />}
          disabled={!desk.canRedo}
          onClick={() => {
            desk.redo();
            announce(s.redone);
          }}
        />
      </div>
    </div>
  );
}
