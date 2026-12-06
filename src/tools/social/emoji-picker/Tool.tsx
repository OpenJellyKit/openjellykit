'use client';

import { CircleAlert, Plus, SmilePlus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  Button,
  CopyButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  Readout,
  ReadoutStatus,
  Spinner,
  TextArea,
  TextInput,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
} from '@/ui';
import { cx } from '@/lib/cx';
import { ToolError } from '@/lib/errors';
import {
  buildCatalog,
  displayName,
  emojiReadout,
  GROUP_KEYS,
  groupLabel,
  nextIndex,
  searchEmoji,
  withTone,
  type Catalog,
  type Emoji,
  type EmojiData,
  type Group,
  type NavKey,
  type ToneKey,
} from './logic';
import { fields } from './options';
import { s } from './strings';
import { createGlyphProbe, EMOJI_FONT, type GlyphProbe } from './support';

let catalogLoad: Promise<Catalog> | null = null;

/** The groups as buttons before the list has loaded, so a group can be chosen at once. */
const PLACEHOLDER_GROUPS: Group[] = GROUP_KEYS.map((key) => ({ key, name: key, emoji: [] }));

/** The emoji data, loaded once per visit (about 30 KB) and kept. */
function loadCatalog(): Promise<Catalog> {
  catalogLoad ??= import('unicode-emoji-json/data-by-emoji.json').then((module) =>
    buildCatalog(module.default as EmojiData),
  );
  catalogLoad.catch(() => {
    catalogLoad = null;
  });
  return catalogLoad;
}

const NAV_KEYS = new Set<string>([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

/** Signs that someone is about to use the page; the data loads on the first of them. */
const INTENT_EVENTS = [
  'pointermove',
  'pointerdown',
  'touchstart',
  'keydown',
  'focusin',
  'wheel',
  'scroll',
];

/** How many emoji to measure before letting the page breathe. */
const PROBE_BATCH = 80;

interface Item {
  emoji: Emoji;
  char: string;
}

type LoadState = 'idle' | 'loading' | 'ready' | 'failed';

export default function EmojiPicker() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const tone = values.tone as ToneKey;

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [query, setQuery] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  const [groupKey, setGroupKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<Emoji | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [text, setText] = useState('');
  const [textRefusal, setTextRefusal] = useState<unknown>(null);

  const probeRef = useRef<GlyphProbe | null | undefined>(undefined);
  const supportRef = useRef(new Map<string, boolean>());
  const [measured, setMeasured] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const helpId = useId();

  const start = useCallback(() => {
    if (loadState === 'loading' || loadState === 'ready') return;
    setLoadState('loading');
    loadCatalog().then(
      (loaded) => {
        // Made before the list shows, so the render that shows it already knows whether the
        // browser lets the page measure (nothing else re-renders when it does not).
        if (probeRef.current === undefined) probeRef.current = createGlyphProbe();
        setCatalog(loaded);
        setLoadState('ready');
      },
      () => setLoadState('failed'),
    );
  }, [loadState]);

  // The list loads on the first sign that someone is using the page, not on arrival.
  useEffect(() => {
    if (loadState !== 'idle') return undefined;
    const onIntent = () => start();
    for (const type of INTENT_EVENTS) {
      window.addEventListener(type, onIntent, { once: true, passive: true, capture: true });
    }
    return () => {
      for (const type of INTENT_EVENTS) window.removeEventListener(type, onIntent, true);
    };
  }, [loadState, start]);

  const searchText = useDebouncedValue(query, 120).trim();
  const results = useMemo(
    () => (catalog && searchText ? searchEmoji(catalog, searchText) : null),
    [catalog, searchText],
  );
  const group = catalog?.groups.find((entry) => entry.key === groupKey) ?? catalog?.groups[0];
  const all = useMemo<Item[]>(() => {
    if (!catalog) return [];
    const list = results ?? group?.emoji ?? [];
    return list.map((emoji) => ({ emoji, char: withTone(emoji, tone, catalog) }));
  }, [catalog, results, group, tone]);

  // Measure what the device can draw, a batch at a time, for the emoji in view.
  useEffect(() => {
    if (all.length === 0) return undefined;
    if (probeRef.current === undefined) probeRef.current = createGlyphProbe();
    const probe = probeRef.current;
    if (!probe) return undefined;
    const known = supportRef.current;
    const pending = all.map((item) => item.char).filter((char) => !known.has(char));
    if (pending.length === 0) return undefined;
    let cursor = 0;
    let timer = 0;
    const step = () => {
      const end = Math.min(cursor + PROBE_BATCH, pending.length);
      for (; cursor < end; cursor += 1) {
        const char = pending[cursor]!;
        known.set(char, probe.draws(char));
      }
      setMeasured((count) => count + 1);
      if (cursor < pending.length) timer = window.setTimeout(step, 0);
    };
    timer = window.setTimeout(step, 0);
    return () => window.clearTimeout(timer);
  }, [all]);

  const known = supportRef.current;
  const isMissing = useCallback((char: string) => known.get(char) === false, [known]);
  // `measured` changes as batches finish, so the marks and counts follow it.
  const missingCount = useMemo(
    () => all.filter((item) => isMissing(item.char)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recount after each measured batch
    [all, isMissing, measured],
  );
  const items = useMemo(
    () => (values.hideMissing ? all.filter((item) => !isMissing(item.char)) : all),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refilter after each measured batch
    [all, values.hideMissing, isMissing, measured],
  );
  const measuredHere = all.filter((item) => known.has(item.char)).length;
  const drewNone = measuredHere >= 30 && missingCount === measuredHere;
  const noProbe = probeRef.current === null;

  // The list can shrink under the focus (a new search, a group, hiding); start again at its top.
  const activeIndex = focusIndex < items.length ? focusIndex : 0;

  function moveFocus(index: number) {
    setFocusIndex(index);
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    cell?.focus();
    cell?.scrollIntoView({ block: 'nearest' });
  }

  function columns(): number {
    const cells = gridRef.current?.querySelectorAll<HTMLElement>('[data-index]');
    if (!cells || cells.length === 0) return 1;
    const top = cells[0]!.offsetTop;
    let count = 0;
    for (const cell of cells) {
      if (cell.offsetTop !== top) break;
      count += 1;
    }
    return Math.max(1, count);
  }

  function choose(index: number) {
    const item = items[index];
    if (!item) return;
    setFocusIndex(index);
    setSelected(item.emoji);
  }

  function onGridKey(event: KeyboardEvent<HTMLDivElement>) {
    if (NAV_KEYS.has(event.key)) {
      event.preventDefault();
      const next = nextIndex(activeIndex, event.key as NavKey, items.length, columns());
      if (next >= 0) moveFocus(next);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
    }
  }

  function onGridClick(event: MouseEvent<HTMLDivElement>) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-index]');
    if (!cell) return;
    choose(Number(cell.dataset.index));
  }

  function takeQuery(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setQuery(next);
    start();
  }

  function pickGroup(key: string) {
    setGroupKey(key);
    setQuery('');
    setFocusIndex(0);
    start();
  }

  function takeText(next: string) {
    const tooLarge = checkText(next);
    setTextRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  const selectedChar = selected && catalog ? withTone(selected, tone, catalog) : '';
  const readout = selected && catalog ? emojiReadout(selected, tone, catalog) : null;
  const selectedMissing = selectedChar !== '' && isMissing(selectedChar);
  const searching = searchText !== '' && results !== null;

  let status = '';
  if (catalog) {
    if (searching) {
      status = results.length > 0 ? s.matches(results.length, searchText) : s.noMatches(searchText);
    } else {
      status = s.shownCount(items.length);
    }
  }
  const hiddenHere = all.length - items.length;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] lg:items-start">
        <Pane title={s.pickTitle} bodyClassName="flex flex-col gap-3">
          <TextInput
            label={s.search}
            value={query}
            onChange={takeQuery}
            placeholder={s.searchPlaceholder}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
          <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
          <div role="group" aria-label={s.groups} className="flex flex-wrap gap-1.5">
            {(catalog?.groups ?? PLACEHOLDER_GROUPS).map((entry) => {
              const label = groupLabel(entry);
              const pressed = catalog !== null && !searching && entry.key === group?.key;
              return (
                <Button
                  key={entry.key}
                  size="sm"
                  variant={pressed ? 'primary' : 'secondary'}
                  aria-pressed={pressed}
                  onClick={() => pickGroup(entry.key)}
                >
                  {entry.emoji[0] ? (
                    <span aria-hidden="true" style={{ fontFamily: EMOJI_FONT }}>
                      {entry.emoji[0].char}
                    </span>
                  ) : null}
                  {label}
                </Button>
              );
            })}
          </div>

          <p aria-live="polite" className="text-sm text-ink-soft" data-emoji-status>
            <span>{status}</span>{' '}
            {catalog && missingCount > 0 && !values.hideMissing ? (
              <span>{s.missingCount(missingCount)}</span>
            ) : null}
            {catalog && values.hideMissing && hiddenHere > 0 ? (
              <span>{s.hiddenCount(hiddenHere)}</span>
            ) : null}
          </p>
          {drewNone ? <Notice tone="warn">{s.noColourFont}</Notice> : null}
          {noProbe && catalog ? <Notice tone="info">{s.noCanvas}</Notice> : null}
          {catalog && values.hideMissing && all.length > 0 && items.length === 0 ? (
            <Notice tone="info">{s.allHidden}</Notice>
          ) : null}

          {loadState === 'failed' ? (
            <ErrorNotice error={new ToolError(s.loadFailed)} />
          ) : !catalog ? (
            <EmptyState
              icon={loadState === 'loading' ? <Spinner /> : <SmilePlus aria-hidden="true" />}
              title={loadState === 'loading' ? s.loadingTitle : s.idleTitle}
            >
              {loadState === 'loading' ? s.loadingText : s.idleText}
            </EmptyState>
          ) : items.length > 0 ? (
            <>
              <p id={helpId} className="sr-only">
                {s.keyboardHelp}
              </p>
              <div
                ref={gridRef}
                role="listbox"
                aria-label={s.gridLabel(
                  searching ? s.searchResults : group ? groupLabel(group) : '',
                )}
                aria-describedby={helpId}
                onKeyDown={onGridKey}
                onClick={onGridClick}
                className="grid max-h-[22rem] scrollbar-slim grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1 overflow-y-auto rounded-md border border-line p-1.5 [contain:content]"
              >
                {items.map((item, index) => {
                  const missing = isMissing(item.char);
                  const chosen = selected === item.emoji;
                  return (
                    <div
                      key={item.emoji.index}
                      role="option"
                      aria-selected={chosen}
                      aria-label={s.emojiLabel(item.emoji.name, missing)}
                      title={item.emoji.name}
                      tabIndex={index === activeIndex ? 0 : -1}
                      data-index={index}
                      data-missing={missing || undefined}
                      onFocus={() => setFocusIndex(index)}
                      className={cx(
                        'relative flex h-11 cursor-pointer touch-manipulation items-center justify-center rounded-md text-2xl select-none',
                        '[contain-intrinsic-size:auto_2.75rem] [content-visibility:auto]',
                        'hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent',
                        chosen && 'bg-accent-soft outline-2 outline-accent',
                        missing && 'border border-dashed border-line-strong',
                      )}
                      style={{ fontFamily: EMOJI_FONT }}
                    >
                      <span aria-hidden="true">{item.char}</span>
                      {missing ? (
                        <CircleAlert
                          aria-hidden="true"
                          className="absolute top-0.5 right-0.5 size-3 text-warn"
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          ) : searching ? (
            <EmptyState title={s.noMatches(searchText)} />
          ) : null}
        </Pane>

        <div className="flex flex-col gap-4">
          <Pane title={s.details} bodyClassName="flex flex-col gap-3">
            <ReadoutStatus summary={readout?.summary} />
            {selected && readout ? (
              <>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="text-5xl leading-none"
                    style={{ fontFamily: EMOJI_FONT }}
                  >
                    {selectedChar}
                  </span>
                  <p className="font-medium text-ink">{displayName(selected.name)}</p>
                </div>
                {selectedMissing ? <Notice tone="warn">{s.detailMissing}</Notice> : null}
                <div className="flex flex-wrap gap-2">
                  <CopyButton
                    text={selectedChar}
                    label={s.copyEmoji}
                    what={s.emojiWhat}
                    variant="primary"
                  />
                  <Button
                    icon={<Plus aria-hidden="true" />}
                    onClick={() => takeText(text + selectedChar)}
                  >
                    {s.addToText}
                  </Button>
                </div>
                <Readout data={{ ...readout, summary: undefined }} />
              </>
            ) : (
              <EmptyState title={s.emptyDetailTitle}>{s.emptyDetailText}</EmptyState>
            )}
          </Pane>
          <Pane title={s.textLabel} bodyClassName="flex flex-col gap-2">
            <TextArea
              hideLabel
              label={s.textLabel}
              value={text}
              onChange={takeText}
              hint={s.textHint}
            />
            {textRefusal ? <ErrorNotice error={textRefusal} /> : null}
            <div className="flex flex-wrap gap-2">
              <CopyButton text={text} label={s.copyText} what={s.textWhat} disabled={text === ''} />
              <Button variant="ghost" onClick={() => takeText('')} disabled={text === ''}>
                {s.clearText}
              </Button>
            </div>
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
