/**
 * What the launcher says about a set of files, worked out apart from how it
 * is drawn: the title, the line of facts under each file, its warnings, the
 * groups a mixed set splits into, what is ranked, and what a screen reader is
 * told. Pure functions of the set, so they are tested without a browser.
 */
import { duplicateGroups, type FileFacts } from '@/lib/file-facts';
import { kindById, matchesToken, type FileFamily, type FileSignal } from '@/lib/file-kinds';
import {
  rankTools,
  type Personal,
  type Ranked,
  type RankItem,
  type Ranking,
  type RankTool,
  type Reason,
} from '@/lib/file-rank';
import { extensionOf } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { SetItem } from './file-set';
import { s } from '@/strings/site/files';

const UNKNOWN_KIND = 'application/octet-stream';

/** A long name shortened in the middle, keeping the start and the extension in view. */
export function middleTruncate(name: string, max = 34): string {
  if (name.length <= max) return name;
  const tail = Math.min(12, Math.floor(max / 3));
  return `${name.slice(0, max - tail - 1)}…${name.slice(-tail)}`;
}

export function kindLabel(facts: FileFacts | null): string {
  if (!facts) return '';
  if (facts.signals.includes('empty')) return s.emptyFile;
  if (facts.kind === UNKNOWN_KIND) return s.unknownKind;
  return kindById(facts.kind)?.label ?? s.unknownKind;
}

/** "PDF document · 12 pages · 3.4 MB": what the file is, in the order a person would say it. */
export function factLine(item: SetItem): string[] {
  const size = formatBytes(item.file.size);
  if (!item.facts) return [size];
  if (item.facts.signals.includes('empty')) return [s.emptyFile];
  return [kindLabel(item.facts), ...item.facts.summary, size];
}

/** What a person should know before choosing a tool, most serious first. */
export function warningsOf(item: SetItem): string[] {
  if (item.unreadable) return [s.unreadable(item.file.name)];
  const facts = item.facts;
  if (!facts) return [];
  const out: string[] = [];
  const has = (signal: FileSignal) => facts.signals.includes(signal);
  if (has('mismatch')) {
    const extension = extensionOf(item.file.name);
    const claimed = kindById(facts.extensionKind ?? '')?.label ?? extension.toUpperCase();
    out.push(
      facts.kind === UNKNOWN_KIND
        ? s.mismatchUnknown(extension, claimed)
        : s.mismatch(extension, kindLabel(facts)),
    );
  }
  if (has('encrypted')) out.push(s.encrypted);
  if (has('undecodable')) out.push(s.undecodable(kindLabel(facts)));
  if (has('parseError')) {
    out.push(
      facts.parseErrorAt
        ? s.parseErrorAt(facts.parseErrorAt.line, facts.parseErrorAt.column)
        : s.parseError,
    );
  }
  if (has('svgHasScripts')) out.push(s.svgScripts);
  if (has('scanned')) out.push(s.scanned);
  if (has('veryLarge')) out.push(s.veryLarge);
  return out;
}

/** Items a tool could be given: read, readable and not empty. */
export function usable(items: readonly SetItem[]): SetItem[] {
  return items.filter(
    (item) => item.facts !== null && !item.unreadable && !item.facts.signals.includes('empty'),
  );
}

export type Subset = { key: string; label: string; items: SetItem[] };

const FAMILY_ORDER: FileFamily[] = [
  'pdf',
  'image',
  'video',
  'audio',
  'document',
  'sheet',
  'slides',
  'data',
  'text',
  'code',
  'ebook',
  'archive',
  'font',
  'subtitle',
  'email',
  'model3d',
  'key',
  'binary',
];

function familyOf(item: SetItem): FileFamily {
  return kindById(item.facts?.kind ?? '')?.family ?? 'binary';
}

/** "3 PDF documents", "2 images": a count of items in words. */
function countLabel(items: readonly SetItem[]): string {
  const kinds = new Set(items.map((item) => item.facts?.kind));
  const [only] = kinds;
  if (kinds.size === 1 && only && only !== UNKNOWN_KIND) {
    const label = kindLabel(items[0]?.facts ?? null);
    return items.length === 1
      ? s.subsetOne(label)
      : s.subsetMany(items.length, s.pluralKind(label));
  }
  return s.subsetFamily(items.length, familyOf(items[0] as SetItem));
}

/**
 * The groups a mixed set splits into: everything, then one group per family
 * of files. A set of one family has no groups to choose between.
 */
export function subsetsOf(items: readonly SetItem[]): Subset[] {
  const ready = usable(items);
  const families = new Map<FileFamily, SetItem[]>();
  for (const item of ready) {
    const family = familyOf(item);
    const group = families.get(family);
    if (group) group.push(item);
    else families.set(family, [item]);
  }
  if (families.size < 2) return [];
  const groups = [...families].sort(
    ([a], [b]) => FAMILY_ORDER.indexOf(a) - FAMILY_ORDER.indexOf(b),
  );
  return [
    { key: 'all', label: s.subsetAll(ready.length), items: ready },
    ...groups.map(([family, group]) => ({ key: family, label: countLabel(group), items: group })),
  ];
}

/** "What do you want to do with report.pdf?", "…these 3 PDF documents?", "…these 5 files?" */
export function launcherTitle(items: readonly SetItem[], text: string | null): string {
  if (items.length === 0) return text === null ? s.titleEmpty : s.titleText;
  const [first] = items;
  if (items.length === 1 && first) return s.titleOne(middleTruncate(first.file.name, 40));
  const kinds = new Set(items.map((item) => item.facts?.kind ?? null));
  const [only] = kinds;
  const sameKnownKind = kinds.size === 1 && only !== null && only !== UNKNOWN_KIND;
  return s.titleMany(
    items.length,
    sameKnownKind ? s.pluralKind(kindLabel(first?.facts ?? null)) : s.nounFiles,
  );
}

/** For a large set: how many of each kind, most numerous first, and the total size. */
export function summaryByKind(items: readonly SetItem[]): string[] {
  const counts = new Map<string, number>();
  let bytes = 0;
  for (const item of items) {
    // Only of files already read. Safari's engine answers the first question
    // about a file's size by asking another process and waiting: for five
    // hundred files not yet touched that froze the page for half a second, at
    // every redraw. Reading a file asks once, in its own turn; after that it is free.
    if (item.facts) bytes += item.file.size;
    const label = item.facts ? kindLabel(item.facts) : s.reading;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const parts = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))
    .slice(0, 4)
    .map(([label, count]) => s.summaryKind(count, label));
  return [...parts, formatBytes(bytes)];
}

/** The first pair of files that are the same, near enough, as indexes into `items`. */
export function firstDuplicate(items: readonly SetItem[]): [SetItem, SetItem] | null {
  const [group] = duplicateGroups(items.map((item) => item.facts));
  const first = items[group?.[0] ?? -1];
  const second = items[group?.[1] ?? -1];
  return first && second ? [first, second] : null;
}

/** Ranks tools for the items that have been read. Null until there is something to rank. */
export function rankItems(
  items: readonly SetItem[],
  tools: readonly RankTool[],
  options: {
    fromFolder?: boolean;
    personal?: Personal;
    excludeTool?: string;
    all?: readonly SetItem[];
  } = {},
): Ranking | null {
  const ready = usable(items);
  if (ready.length === 0) return null;
  const rankable: RankItem[] = ready.map((item) => ({
    kind: item.facts?.kind ?? UNKNOWN_KIND,
    signals: item.facts?.signals ?? [],
    size: item.file.size,
  }));
  const setSignals: FileSignal[] = [];
  if (options.fromFolder) setSignals.push('fromFolder');
  if (duplicateGroups(ready.map((item) => item.facts)).length > 0)
    setSignals.push('duplicateSizes');
  return rankTools({
    items: rankable,
    tools,
    setSignals,
    ...(options.personal ? { personal: options.personal } : {}),
    ...(options.excludeTool ? { excludeTool: options.excludeTool } : {}),
  });
}

/**
 * Whether every tool on offer takes the files only because it takes any file at all. A tool may
 * name a kind beside `*` (a gzip tool takes gzip files to unpack, and anything to pack): for a file
 * of a kind it does not name, it is a catch-all like the others. `kind` is the files' one kind.
 */
export function onlyGenericTools(ranking: Ranking, kind?: string): boolean {
  const named = kind ? kindById(kind) : undefined;
  const all = [...ranking.byIntent.flatMap((group) => group.tools), ...ranking.blocked];
  return (
    all.length > 0 &&
    all.every(
      ({ tool }) =>
        tool.kinds.includes('*') &&
        tool.kinds.every((token) => token === '*' || !named || !matchesToken(token, named)),
    )
  );
}

export type BlockedGroup = { signal: FileSignal; tools: Ranked[] };

/**
 * The tools that cannot work on the files as they are, gathered by what stops
 * them: one locked PDF sets dozens of tools apart for the one reason, which is
 * then said once. Groups in the order their first tool ranks.
 */
export function blockedGroups(blocked: readonly Ranked[]): BlockedGroup[] {
  const groups = new Map<FileSignal, Ranked[]>();
  for (const entry of blocked) {
    const signal = entry.blocked?.signal;
    if (!signal) continue;
    const group = groups.get(signal);
    if (group) group.push(entry);
    else groups.set(signal, [entry]);
  }
  return [...groups].map(([signal, tools]) => ({ signal, tools }));
}

/** Why a tool is suggested, in words. Empty when there is nothing worth saying. */
export function reasonText(reason: Reason | undefined, total: number): string {
  if (!reason) return '';
  switch (reason.type) {
    case 'bestFor':
      return s.reasonBestFor(kindById(reason.kind)?.label ?? '');
    case 'signal':
      return s.reasonSignal(reason.signal);
    case 'setFit':
      return s.reasonSet(reason.count);
    case 'pairing':
      return s.reasonPairing;
    case 'personal':
      return s.reasonPersonal;
    case 'partial':
      return s.reasonPartial(reason.takes, total);
  }
}

/** What a screen reader is told once the files have been read and ranked. */
export function announcement(items: readonly SetItem[], ranking: Ranking | null): string {
  const ready = usable(items);
  if (ready.length === 0 || !ranking) return '';
  const first = ranking.top[0];
  const [only] = ready;
  if (ready.length === 1 && only) {
    const warning = warningsOf(only)[0];
    const facts = factLine(only).join(', ');
    const said = s.announceOne(only.file.name, facts, ranking.top.length, ranking.eligible);
    return warning ? `${said} ${warning}` : said;
  }
  return first ? s.announceMany(ready.length, first.tool.action) : s.announceNone(ready.length);
}
