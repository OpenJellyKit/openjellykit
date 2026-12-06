/**
 * Which tools fit the files someone is holding, and in what order.
 *
 * A pure function over three things: what each tool declares in its meta.ts
 * (`accepts`, `produces`, `limits`), what the files are (kind, signals, size),
 * and optionally which tools this person favours. The same input always gives
 * the same output. Nothing is fetched and nothing is remembered here.
 *
 * The tools arrive as rows of /file-index.json, a compact file the build
 * writes from the registry and the launcher fetches the first time a file
 * arrives. `parseFileIndex` is deliberately forgiving of rows it does not
 * understand: a page left open across a deployment may read a newer index.
 */
import {
  FILE_SIGNALS,
  isAcceptToken,
  kindById,
  matchesToken,
  TEXT_SIGNALS,
  TOOL_INTENTS,
  type AcceptToken,
  type FileKind,
  type FileSignal,
  type TextSignal,
  type ToolIntent,
} from './file-kinds';
// Types only: the contract's validation must not ride along into the browser.
import type { ResolvedTool } from './tool';
import { toolId } from './tool-path';

/* ----------------------------------------------------------------------- */
/* The index                                                                */
/* ----------------------------------------------------------------------- */

export const FILE_INDEX_VERSION = 1;
export const FILE_INDEX_PATH = '/file-index.json';

const FLAG_MIXED = 1;
const FLAG_PREFERS_MANY = 2;
const FLAG_HEAVY = 4;

/** One tool, as /file-index.json carries it. Positional to stay small. */
export type FileIndexRow = [
  id: string,
  title: string,
  action: string,
  intent: string,
  relevance: number,
  kinds: string[],
  minFiles: number,
  /** 0 means no limit. */
  maxFiles: number,
  flags: number,
  bestFor: string[],
  boostWhen: string[],
  demoteWhen: string[],
  mustInclude: string[],
  produces: string[],
  /** Per-file size from which the tool warns. 0 means it has not said. */
  warnBytes: number,
  /** Kinds of pasted text the tool recognises. */
  text: string[],
];

export type FileIndexFile = { v: number; tools: FileIndexRow[] };

/** A tool as the ranking sees it. */
export type RankTool = {
  id: string;
  title: string;
  action: string;
  intent: ToolIntent;
  relevance: number;
  kinds: readonly AcceptToken[];
  minFiles: number;
  /** Infinity when the tool sets no limit. */
  maxFiles: number;
  mixedKinds: boolean;
  prefersMany: boolean;
  /** Downloads a large engine on first use. */
  heavy: boolean;
  bestFor: readonly string[];
  boostWhen: readonly FileSignal[];
  demoteWhen: readonly FileSignal[];
  mustInclude: readonly AcceptToken[];
  produces: readonly AcceptToken[];
  warnBytes: number;
  text: readonly TextSignal[];
};

/** The row for a tool, or null when it takes neither files nor pasted text. */
export function toIndexRow(tool: ResolvedTool): FileIndexRow | null {
  const accepts = tool.accepts;
  if (!accepts) return null;
  const flags =
    (accepts.mixedKinds ? FLAG_MIXED : 0) |
    (accepts.prefersMany ? FLAG_PREFERS_MANY : 0) |
    (tool.flags.heavy ? FLAG_HEAVY : 0);
  const maxFiles = Math.min(accepts.maxFiles ?? Infinity, tool.limits?.maxFiles ?? Infinity);
  return [
    toolId(tool),
    tool.title,
    accepts.action,
    accepts.intent,
    accepts.relevance,
    [...accepts.kinds],
    accepts.minFiles ?? 1,
    Number.isFinite(maxFiles) ? maxFiles : 0,
    flags,
    [...(accepts.bestFor ?? [])],
    [...(accepts.boostWhen ?? [])],
    [...(accepts.demoteWhen ?? [])],
    [...(accepts.mustInclude ?? [])],
    [...(tool.produces?.kinds ?? [])],
    tool.limits?.warnBytes ?? 0,
    [...(accepts.text ?? [])],
  ];
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

function fromIndexRow(row: unknown, categories: ReadonlySet<string>): RankTool | null {
  if (!Array.isArray(row) || row.length < 16) return null;
  const [id, title, action, intent, relevance, kinds, minFiles, maxFiles, flags] = row as unknown[];
  const lists = row.slice(9, 14) as unknown[];
  const [warnBytes, text] = row.slice(14, 16) as unknown[];
  if (typeof id !== 'string' || typeof title !== 'string' || typeof action !== 'string')
    return null;
  // A tool in a category this build does not have has no page here to open.
  if (!categories.has(id.split('/', 1)[0] ?? '') || !/^[a-z]+\/[a-z0-9-]+$/.test(id)) return null;
  if (!(TOOL_INTENTS as readonly string[]).includes(intent as string)) return null;
  if (!isCount(relevance) || !isCount(minFiles) || !isCount(maxFiles) || !isCount(flags))
    return null;
  if (!isStrings(kinds) || !lists.every(isStrings) || !isCount(warnBytes) || !isStrings(text)) {
    return null;
  }
  const [bestFor, boostWhen, demoteWhen, mustInclude, produces] = lists as string[][];
  const signals = (names: string[] = []) =>
    names.filter((name): name is FileSignal => (FILE_SIGNALS as readonly string[]).includes(name));
  // Tokens a newer build may know and this one does not are dropped, not fatal.
  const tokens = (names: string[] = []) => names.filter(isAcceptToken);
  return {
    id,
    title,
    action,
    intent: intent as ToolIntent,
    relevance: Math.min(100, relevance),
    kinds: tokens(kinds),
    minFiles: Math.max(1, minFiles),
    maxFiles: maxFiles === 0 ? Infinity : maxFiles,
    mixedKinds: (flags & FLAG_MIXED) !== 0,
    prefersMany: (flags & FLAG_PREFERS_MANY) !== 0,
    heavy: (flags & FLAG_HEAVY) !== 0,
    bestFor: bestFor ?? [],
    boostWhen: signals(boostWhen),
    demoteWhen: signals(demoteWhen),
    mustInclude: tokens(mustInclude),
    produces: tokens(produces),
    warnBytes,
    text: (text ?? []).filter((name): name is TextSignal =>
      (TEXT_SIGNALS as readonly string[]).includes(name),
    ),
  };
}

/**
 * Reads /file-index.json. Returns null when the file is not an index this
 * code understands (another version, or not the index at all); otherwise the
 * tools in it, leaving out any row that is malformed or names a category this
 * build does not have.
 */
export function parseFileIndex(file: unknown, categories: readonly string[]): RankTool[] | null {
  if (typeof file !== 'object' || file === null) return null;
  const { v, tools } = file as Partial<FileIndexFile>;
  if (v !== FILE_INDEX_VERSION || !Array.isArray(tools)) return null;
  const known = new Set(categories);
  const seen = new Set<string>();
  const out: RankTool[] = [];
  for (const row of tools) {
    const tool = fromIndexRow(row, known);
    if (!tool || seen.has(tool.id)) continue;
    seen.add(tool.id);
    out.push(tool);
  }
  return out;
}

/* ----------------------------------------------------------------------- */
/* Ranking                                                                  */
/* ----------------------------------------------------------------------- */

export type RankItem = { kind: string; signals: readonly FileSignal[]; size: number };

export type Personal = {
  favorites?: ReadonlySet<string>;
  /** Tool ids, most recently used first. */
  recent?: readonly string[];
  /** kind id -> tool id -> times used. Counts only. */
  kindUse?: Readonly<Record<string, Readonly<Record<string, number>>>>;
};

export type RankInput = {
  items: readonly RankItem[];
  tools: readonly RankTool[];
  /** Signals about the set as a whole: fromFolder, duplicateSizes, checksumListPresent. */
  setSignals?: readonly FileSignal[];
  personal?: Personal;
  /** A tool not to offer: the one the files just came out of. */
  excludeTool?: string;
  /** How many suggestions to pick. Default 3. */
  picks?: number;
};

export type Reason =
  | { type: 'bestFor'; kind: string }
  | { type: 'signal'; signal: FileSignal }
  | { type: 'setFit'; count: number }
  | { type: 'pairing' }
  | { type: 'personal' }
  /** The tool takes fewer files than there are: it would get the first `takes`. */
  | { type: 'partial'; takes: number };

export type Ranked = {
  tool: RankTool;
  score: number;
  reason?: Reason;
  /** How many of the files the tool would take. Less than all of them when it has a limit. */
  takes: number;
  /** A file is at or over the size from which the tool warns. */
  oversize: boolean;
  /** Set when a file carries a signal under which the tool cannot work. */
  blocked?: { signal: FileSignal; fix?: RankTool };
};

export type Ranking = {
  /** The suggestions, best first. */
  top: Ranked[];
  /** Every tool that fits, grouped, the group with the best tool first. */
  byIntent: { intent: ToolIntent; tools: Ranked[] }[];
  /** Tools that fit the files but not their state (locked, undecodable). */
  blocked: Ranked[];
  /** How many tools fit, blocked ones included. */
  eligible: number;
};

/** Signals that change what is possible, not just what is apt. */
const CRITICAL: ReadonlySet<FileSignal> = new Set([
  'encrypted',
  'undecodable',
  'mismatch',
  'unknown',
  'scanned',
]);

const UNKNOWN: FileKind = {
  id: 'application/octet-stream',
  family: 'binary',
  label: '',
  extensions: [],
};

/** How closely a token names a kind: an exact id beats a wildcard beats "anything". */
function tokenWeight(token: AcceptToken, kind: FileKind): number | null {
  if (!matchesToken(token, kind)) return null;
  if (token === '*') return -20;
  if (token === 'textual') return -10;
  if (token === 'image:raster' || token.endsWith('/*')) return 5;
  return 10;
}

function bestWeight(tokens: readonly AcceptToken[], kind: FileKind): number | null {
  let best: number | null = null;
  for (const token of tokens) {
    const weight = tokenWeight(token, kind);
    if (weight !== null && (best === null || weight > best)) best = weight;
  }
  return best;
}

type SetShape = {
  /** How many files there are. */
  count: number;
  /** The distinct kinds among them: a set of 2,000 photos is one kind, checked once. */
  kinds: FileKind[];
  families: ReadonlySet<string>;
  signals: ReadonlySet<FileSignal>;
  largest: number;
};

function describeSet(input: RankInput): SetShape {
  const distinct = new Map<string, FileKind>();
  for (const item of input.items) {
    if (!distinct.has(item.kind)) distinct.set(item.kind, kindById(item.kind) ?? UNKNOWN);
  }
  const kinds = [...new Set(distinct.values())];
  const signals = new Set<FileSignal>(input.setSignals ?? []);
  let largest = 0;
  for (const item of input.items) {
    for (const signal of item.signals) signals.add(signal);
    largest = Math.max(largest, item.size);
  }
  return {
    count: input.items.length,
    kinds,
    families: new Set(kinds.map((kind) => kind.family)),
    signals,
    largest,
  };
}

/**
 * A conversion that would hand back the kind it was given: WAV to "Convert to
 * WAV". Only when the tool takes other kinds too; a PDF tool that makes a
 * better PDF is not a no-op. Never for text: a kind says nothing about what a
 * text tool does to the words (decoding entities turns text into text).
 */
function isNoOp(tool: RankTool, set: SetShape): boolean {
  const only = tool.produces.length === 1 ? tool.produces[0] : undefined;
  const made = only ? kindById(only) : undefined;
  if (tool.intent !== 'convert' || !only || !made || made.textual) return false;
  if (!set.kinds.every((kind) => kind.id === only)) return false;
  return tool.kinds.some((token) => token !== only);
}

/** How many of the set's files the tool can take, or 0 when it does not fit. */
function fit(tool: RankTool, set: SetShape): { takes: number; specificity: number } | null {
  const count = set.count;
  if (tool.kinds.length === 0 || count < tool.minFiles) return null;
  let specificity = Infinity;
  for (const kind of set.kinds) {
    const weight = bestWeight(tool.kinds, kind);
    if (weight === null) return null;
    specificity = Math.min(specificity, weight);
  }
  if (!tool.mixedKinds && set.families.size > 1) return null;
  for (const token of tool.mustInclude) {
    if (!set.kinds.some((kind) => matchesToken(token, kind))) return null;
  }
  if (isNoOp(tool, set)) return null;
  return { takes: Math.min(count, tool.maxFiles), specificity };
}

function personalScore(tool: RankTool, set: SetShape, personal: Personal | undefined): number {
  if (!personal) return 0;
  let score = personal.favorites?.has(tool.id) ? 15 : 0;
  const recency = personal.recent?.indexOf(tool.id) ?? -1;
  if (recency >= 0 && recency < 3) score += 10;
  else if (recency >= 3 && recency < 10) score += 5;
  let uses = 0;
  for (const kind of set.kinds) uses += personal.kindUse?.[kind.id]?.[tool.id] ?? 0;
  return score + Math.min(15, 5 * uses);
}

function score(
  tool: RankTool,
  set: SetShape,
  input: RankInput,
  fitted: { takes: number; specificity: number },
): Ranked {
  const count = set.count;
  const bestKind = set.kinds.find((kind) => tool.bestFor.includes(kind.id));
  const terms: [points: number, reason: Reason][] = [];

  // A converter named for one kind is a poor answer to any other kind it happens to read.
  const base = tool.bestFor.length > 0 && !bestKind ? tool.relevance / 2 : tool.relevance;
  if (bestKind) terms.push([15, { type: 'bestFor', kind: bestKind.id }]);
  if (count >= 2 && fitted.takes === count && (tool.minFiles >= 2 || tool.prefersMany)) {
    terms.push([40, { type: 'setFit', count }]);
  }
  if (set.families.size >= 2 && tool.mixedKinds && !tool.kinds.includes('*')) {
    terms.push([Math.min(50, tool.relevance), { type: 'pairing' }]);
  }
  for (const signal of tool.boostWhen.filter((name) => set.signals.has(name)).slice(0, 2)) {
    terms.push([CRITICAL.has(signal) ? 80 : 15, { type: 'signal', signal }]);
  }
  const personal = Math.min(40, personalScore(tool, set, input.personal));
  if (personal > 0) terms.push([personal, { type: 'personal' }]);

  let total = base + fitted.specificity;
  let reason: Reason | undefined;
  let most = 0;
  for (const [points, why] of terms) {
    total += points;
    if (points > most) {
      most = points;
      reason = why;
    }
  }
  if (fitted.takes < count) {
    total -= 25;
    reason = { type: 'partial', takes: fitted.takes };
  }
  const ranked: Ranked = {
    tool,
    score: Math.round(total),
    takes: fitted.takes,
    oversize: tool.warnBytes > 0 && set.largest >= tool.warnBytes,
  };
  if (reason) ranked.reason = reason;
  return ranked;
}

function byScore(a: Ranked, b: Ranked): number {
  return (
    b.score - a.score ||
    b.tool.relevance - a.tool.relevance ||
    a.tool.title.localeCompare(b.tool.title, 'en') ||
    (a.tool.id < b.tool.id ? -1 : a.tool.id > b.tool.id ? 1 : 0)
  );
}

/** Scores below this are too weak to suggest, though the tool is still listed. */
const SUGGESTION_FLOOR = 30;

function pickTop(sorted: readonly Ranked[], limit: number): Ranked[] {
  const picked: Ranked[] = [];
  const skipped: Ranked[] = [];
  const perIntent = new Map<ToolIntent, number>();
  const labels = new Set<string>();
  for (const candidate of sorted) {
    if (picked.length >= limit) break;
    if (candidate.score < SUGGESTION_FLOOR) break;
    const label = candidate.tool.action.toLowerCase();
    if (labels.has(label)) continue;
    // Variety first: at most two suggestions that do the same sort of thing.
    if ((perIntent.get(candidate.tool.intent) ?? 0) >= 2) {
      skipped.push(candidate);
      continue;
    }
    picked.push(candidate);
    labels.add(label);
    perIntent.set(candidate.tool.intent, (perIntent.get(candidate.tool.intent) ?? 0) + 1);
  }
  for (const candidate of skipped) {
    if (picked.length >= limit) break;
    const label = candidate.tool.action.toLowerCase();
    if (labels.has(label)) continue;
    picked.push(candidate);
    labels.add(label);
  }
  return picked.sort(byScore);
}

/** Ranks the tools for a set of files. With no files, nothing fits. */
export function rankTools(input: RankInput): Ranking {
  if (input.items.length === 0) return { top: [], byIntent: [], blocked: [], eligible: 0 };
  const set = describeSet(input);
  const open: Ranked[] = [];
  const blocked: Ranked[] = [];

  for (const tool of input.tools) {
    if (tool.id === input.excludeTool) continue;
    const fitted = fit(tool, set);
    if (!fitted) continue;
    const ranked = score(tool, set, input, fitted);
    const stop = tool.demoteWhen.find((signal) => set.signals.has(signal));
    if (stop) blocked.push({ ...ranked, blocked: { signal: stop } });
    else open.push(ranked);
  }
  open.sort(byScore);
  blocked.sort(byScore);

  // What would clear the way: the best open tool that is for this very state
  // and makes something the blocked tool takes.
  for (const entry of blocked) {
    const signal = entry.blocked?.signal;
    const fix = open.find(
      (candidate) =>
        signal !== undefined &&
        candidate.tool.boostWhen.includes(signal) &&
        candidate.tool.produces.some((made) =>
          entry.tool.kinds.some((token) => token === made || coversToken(token, made)),
        ),
    );
    if (fix && entry.blocked) entry.blocked.fix = fix.tool;
  }

  const groups = new Map<ToolIntent, Ranked[]>();
  for (const entry of open) {
    const group = groups.get(entry.tool.intent);
    if (group) group.push(entry);
    else groups.set(entry.tool.intent, [entry]);
  }
  return {
    top: pickTop(open, input.picks ?? 3),
    byIntent: [...groups].map(([intent, tools]) => ({ intent, tools })),
    blocked,
    eligible: open.length + blocked.length,
  };
}

/** Whether an accept token takes everything a produced token can be. */
function coversToken(accepts: AcceptToken, produced: AcceptToken): boolean {
  if (accepts === '*') return true;
  const kind = kindById(produced);
  return kind ? matchesToken(accepts, kind) : false;
}

/** Tools that recognise a kind of pasted text, the most relevant first. */
export function rankTextTools(
  signals: readonly { signal: TextSignal; confidence: number }[],
  tools: readonly RankTool[],
): RankTool[] {
  const scored: { tool: RankTool; score: number }[] = [];
  for (const tool of tools) {
    let best = 0;
    for (const { signal, confidence } of signals) {
      if (tool.text.includes(signal)) best = Math.max(best, confidence * (50 + tool.relevance));
    }
    if (best > 0) scored.push({ tool, score: best });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.tool.title.localeCompare(b.tool.title, 'en'))
    .map((entry) => entry.tool);
}

/**
 * The files a reachability check should hold to be offered `tool`: the fewest
 * it needs, of the most specific kind its first token names, plus one for
 * each kind it insists on. `*` stands for a file nobody recognises.
 */
export function sampleSetFor(tool: RankTool, allKinds: readonly FileKind[]): RankItem[] {
  const pick = (token: AcceptToken): string => {
    if (token === '*') return UNKNOWN.id;
    // The kind a no-op rule would not object to: one the tool does not make.
    const fitting = allKinds.filter((kind) => matchesToken(token, kind));
    const fresh = fitting.find((kind) => !tool.produces.includes(kind.id));
    return (fresh ?? fitting[0] ?? UNKNOWN).id;
  };
  const first = tool.kinds[0];
  if (first === undefined) return [];
  const kinds = Array.from({ length: tool.minFiles }, () => pick(first));
  for (const token of tool.mustInclude) {
    const have = kinds.some((id) => matchesToken(token, kindById(id) ?? UNKNOWN));
    if (!have) kinds.push(pick(token));
  }
  return kinds.map((kind) => ({ kind, signals: [], size: 1024 }));
}
