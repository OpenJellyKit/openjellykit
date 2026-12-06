/**
 * The contract every tool's `meta.ts` fulfils (version 2). Pure data and pure
 * functions: safe to import from server components, tests and scripts.
 *
 * A folder under src/tools is one of two things:
 *
 *   a tool     its own code: meta.ts, logic.ts, logic.test.ts, Tool.tsx
 *   a preset   meta.ts only, with `preset: { of, values }`: the page renders
 *              the host tool with those starting values
 *
 * Reference: docs/ADDING_A_TOOL.md
 */

import { CATEGORY_IDS, type CategoryId } from '@/content/categories';
import { coerceValue, type Field, type Fields, type FieldValue } from './fields';
import {
  FILE_SIGNALS,
  TEXT_SIGNALS,
  TOOL_INTENTS,
  isAcceptToken,
  kindById,
  matchesToken,
  tokensCover,
  type AcceptToken,
  type FileSignal,
  type TextSignal,
  type ToolIntent,
} from './file-kinds';
import { MAX_TEXT_BYTES, resolveLimits } from './limits';
import { DESCRIPTION_LENGTH } from './page-copy';
import { toolId, toolPath } from './tool-path';

export type ToolCategoryId = CategoryId;

export type ToolFlags = {
  /**
   * The tool downloads a large engine (several MB of wasm or a big library) the
   * first time it runs. The page shows a notice so the wait is expected.
   */
  heavy?: boolean;
  /** Compute runs in a Web Worker, so the page stays responsive. */
  needsWorker?: boolean;
  /**
   * The tool cannot work unless the page is cross-origin isolated
   * (SharedArrayBuffer). The site is not: it sends no
   * Cross-Origin-Embedder-Policy, since nothing needs it. Validation refuses
   * this flag until the platform turns isolation back on.
   */
  needsIsolation?: boolean;
  /**
   * The tool sends requests to an address the person enters (an HTTP client,
   * a WebSocket tester). It is the one exception to "nothing leaves this
   * device": the page says so, and the tool's copy may not claim otherwise.
   */
  network?: boolean;
  /**
   * The tool runs code the person supplies. It must do so only inside the
   * shared isolated frame, never in the page itself.
   */
  sandbox?: boolean;
  /**
   * The tool keeps the person's content on this device between visits (notes,
   * boards, drafts). It must use the shared document store, so the content
   * can be exported and is removed by "erase everything" in Settings.
   */
  persists?: boolean;
};

export const TOOL_FLAGS = [
  'heavy',
  'needsWorker',
  'needsIsolation',
  'network',
  'sandbox',
  'persists',
] as const satisfies readonly (keyof ToolFlags)[];

export type ToolFaq = {
  /** A question, ending in a question mark. */
  q: string;
  /** A plain-text answer of one to three sentences. */
  a: string;
};

// Declared with the rest of the file vocabulary, so that code which ranks
// tools in the browser does not have to carry this module's validation.
export { TOOL_INTENTS };
export type { ToolIntent };

/**
 * What a tool takes: files, pasted text, or both. This is what lets the site
 * offer the tool to someone holding a matching file and hand that file over.
 */
export type ToolAccepts = {
  /**
   * File kinds, as tokens from `@/lib/file-kinds`: a kind id
   * ('application/pdf'), a wildcard ('image/*'), 'image:raster', 'textual' or
   * '*'. Empty for a tool that only recognises pasted text.
   */
  kinds: readonly AcceptToken[];
  /** Fewest files the action needs. Default 1. Merging needs 2. */
  minFiles?: number;
  /** Most files the action takes. Default: no limit. A single-document tool takes 1. */
  maxFiles?: number;
  /**
   * What the person is choosing, verb first, sentence case, 2 to 32
   * characters, no tool name and no trailing punctuation: "Compress",
   * "Convert to PNG", "Remove password".
   */
  action: string;
  intent: ToolIntent;
  /** 0 to 100: how often someone holding a matching file wants this. */
  relevance: number;
  /** Kind ids for which this is the headline action (HEIC for heic-to-jpg). */
  bestFor?: readonly string[];
  /** Signals that make the tool more apt: ['large'] for a compressor. */
  boostWhen?: readonly FileSignal[];
  /** Signals under which the tool cannot work: ['encrypted'] for most PDF tools. */
  demoteWhen?: readonly FileSignal[];
  /** For pairing tools: the set must include at least one file matching each token. */
  mustInclude?: readonly AcceptToken[];
  /** The tool takes files of different families together (a video plus subtitles). */
  mixedKinds?: boolean;
  /** The tool gets more useful with more files (images to PDF, zip). */
  prefersMany?: boolean;
  /** Pasted text the tool recognises: ['jwt'], ['base64'], ['json']. */
  text?: readonly TextSignal[];
};

/** What a tool makes, so its output can be offered to the next tool. */
export type ToolProduces = {
  /** Kind tokens, as in `accepts.kinds`. */
  kinds: readonly AcceptToken[];
};

/**
 * How much a tool will take. Shells refuse more with a clear message, before
 * reading anything, instead of freezing the page. Omitted fields fall back to
 * the defaults in `@/lib/limits`.
 */
export type ToolLimits = {
  /** Largest single file, in bytes. */
  maxInputBytes?: number;
  /** Largest text a text input may hold, in UTF-8 bytes. At most 32 MiB. */
  maxTextBytes?: number;
  /** Most files in one go. Never above `accepts.maxFiles`. */
  maxFiles?: number;
  /** Largest combined size of the files in one go, in bytes. */
  maxTotalBytes?: number;
  /**
   * Per-file size from which the tool is likely to be slow or short of memory.
   * Shown as a warning, never a refusal.
   */
  warnBytes?: number;
};

export type ToolPreset = {
  /** Id (`category/slug`) of the host tool this route renders. */
  of: string;
  /** Starting values for the host's fields. The rest keep the host's defaults. */
  values: Readonly<Record<string, FieldValue>>;
};

type ToolBase = {
  /** Kebab-case, unique across the site, identical to the folder name. */
  slug: string;
  /** Identical to the parent folder name. */
  category: ToolCategoryId;
  /** Title Case name of the tool, e.g. "JSON Formatter". 3 to 60 characters. */
  title: string;
  /** One sentence for listings and the meta description. 100 to 160 characters. */
  description: string;
  /** One or two paragraphs for the tool page. 120 to 900 characters. */
  intro: string;
  /**
   * Lowercase search terms and synonyms people might type that are not already
   * in the title: "beautify", "pretty print", "minify". 3 to 24 entries.
   */
  keywords: string[];
  /** 2 to 6 questions with answers. Rendered on the page and as FAQ JSON-LD. */
  faq: ToolFaq[];
  accepts?: ToolAccepts;
  produces?: ToolProduces;
  limits?: ToolLimits;
};

/** A tool with code of its own. */
export type OwnToolMeta = ToolBase & {
  /**
   * Ids (`category/slug`) of tools a person might want next. 2 to 8 entries.
   * An id may point at a tool that has not been built yet: unknown ids are
   * skipped at render time and the list is topped up from the same category.
   */
  related: string[];
  flags?: ToolFlags;
  /** How the tool works, as 2 to 6 short steps or statements. */
  howItWorks: string[];
  preset?: undefined;
};

/** A route that renders another tool with different starting values. */
export type PresetToolMeta = ToolBase & {
  preset: ToolPreset;
  /** Optional. Defaults to the host's list; the host itself is always offered. */
  related?: string[];
  /** Optional. Defaults to the host's steps. */
  howItWorks?: string[];
  /** A preset runs its host's code, so it has the host's flags. */
  flags?: undefined;
};

export type ToolMeta = OwnToolMeta | PresetToolMeta;

/**
 * A tool as the site renders it: a preset's missing pieces filled in from its
 * host, so nothing downstream needs to know the difference.
 */
export type ResolvedTool = ToolBase & {
  related: string[];
  flags: ToolFlags;
  howItWorks: string[];
  /** Id of the tool whose code this route runs: its own, unless it is a preset. */
  host: string;
  /** Present on preset routes only. */
  preset?: ToolPreset;
};

/** Identity helper that gives `meta.ts` full type checking. */
export function defineTool(meta: ToolMeta): ToolMeta {
  return meta;
}

export function isPreset(meta: ToolMeta): meta is PresetToolMeta {
  return meta.preset !== undefined;
}

/** Fills a preset in from its host. A tool of its own resolves to itself. */
export function resolveTool(meta: ToolMeta, host?: ToolMeta): ResolvedTool {
  if (!isPreset(meta)) {
    return { ...meta, flags: meta.flags ?? {}, host: toolId(meta), preset: undefined };
  }
  const own = host && !isPreset(host) ? host : undefined;
  return {
    ...meta,
    related: meta.related ?? own?.related ?? [],
    howItWorks: meta.howItWorks ?? own?.howItWorks ?? [],
    flags: own?.flags ?? {},
    accepts: meta.accepts ?? own?.accepts,
    produces: meta.produces ?? own?.produces,
    // A preset may tighten its host's limits. What it leaves out stays as the
    // host set it, not at the site-wide default.
    limits: own?.limits || meta.limits ? { ...own?.limits, ...meta.limits } : undefined,
    host: meta.preset.of,
  };
}

export { toolId, toolPath };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOOL_ID = /^[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

function lengthProblem(label: string, value: string, min: number, max: number): string | null {
  const length = value.trim().length;
  if (length < min) return `${label} is too short (${length} characters, minimum ${min})`;
  if (length > max) return `${label} is too long (${length} characters, maximum ${max})`;
  return null;
}

function countProblem(label: string, items: unknown[], min: number, max: number): string | null {
  if (!Array.isArray(items)) return `${label} must be an array`;
  if (items.length < min) return `${label} needs at least ${min} entries (has ${items.length})`;
  if (items.length > max) return `${label} allows at most ${max} entries (has ${items.length})`;
  return null;
}

const isWhole = (value: unknown): value is number => Number.isInteger(value);

function tokenProblems(label: string, tokens: readonly string[]): string[] {
  const problems: string[] = [];
  for (const token of tokens) {
    if (!isAcceptToken(token)) {
      problems.push(
        `${label} entry "${token}" is not a known file kind (see src/lib/file-kinds.ts)`,
      );
    }
  }
  if (new Set(tokens).size !== tokens.length) problems.push(`${label} contains duplicates`);
  return problems;
}

/** Joining words a Title Case title leaves in lower case, after its first word. */
const MINOR_WORDS = new Set(
  'a an and as at by for from in into of on or per the to via vs with'.split(' '),
);

/**
 * Each word starts with a capital, except a joining word after the first. A
 * word with a capital elsewhere is a brand's own spelling (vCard, cURL) and is
 * left as it is; a word that starts with a digit or a symbol has no case.
 */
function titleCaseProblem(title: string): string | null {
  const lower = title
    .trim()
    .split(/\s+/)
    .filter(
      (word, index) =>
        /^\p{Ll}/u.test(word) && !/\p{Lu}/u.test(word) && !(index > 0 && MINOR_WORDS.has(word)),
    );
  return lower.length > 0
    ? `title must be in Title Case: capitalise "${lower.join('", "')}"`
    : null;
}

function acceptsProblems(accepts: ToolAccepts, title: string): string[] {
  const problems: string[] = [];
  const kinds = accepts.kinds ?? [];
  const text = accepts.text ?? [];
  if (!Array.isArray(accepts.kinds)) problems.push('accepts.kinds must be an array');
  if (kinds.length === 0 && text.length === 0) {
    problems.push('accepts must name at least one file kind or one kind of pasted text');
  }
  problems.push(...tokenProblems('accepts.kinds', kinds));

  const min = accepts.minFiles ?? 1;
  if (!isWhole(min) || min < 1) problems.push('accepts.minFiles must be a whole number, 1 or more');
  if (accepts.maxFiles !== undefined && (!isWhole(accepts.maxFiles) || accepts.maxFiles < min)) {
    problems.push('accepts.maxFiles must be a whole number, at least accepts.minFiles');
  }
  if (kinds.length === 0 && (accepts.minFiles !== undefined || accepts.maxFiles !== undefined)) {
    problems.push('accepts.minFiles and accepts.maxFiles need at least one entry in accepts.kinds');
  }

  const action = accepts.action ?? '';
  const length = lengthProblem('accepts.action', action, 2, 32);
  if (length) problems.push(length);
  if (!/^\p{Lu}/u.test(action.trim())) {
    problems.push('accepts.action must start with a capital letter');
  }
  if (/[.!?:;,]$/.test(action.trim())) {
    problems.push('accepts.action must not end with punctuation');
  }
  if (title.trim() && action.toLowerCase().includes(title.trim().toLowerCase())) {
    problems.push('accepts.action must not contain the tool title: name the action, not the tool');
  }

  if (!(TOOL_INTENTS as readonly string[]).includes(accepts.intent)) {
    problems.push(`accepts.intent must be one of: ${TOOL_INTENTS.join(', ')}`);
  }
  if (!isWhole(accepts.relevance) || accepts.relevance < 0 || accepts.relevance > 100) {
    problems.push('accepts.relevance must be a whole number from 0 to 100');
  }

  for (const id of accepts.bestFor ?? []) {
    const entry = kindById(id);
    if (!entry) problems.push(`accepts.bestFor entry "${id}" is not a file kind id`);
    else if (!kinds.some((token) => matchesToken(token, entry))) {
      problems.push(`accepts.bestFor entry "${id}" is not covered by accepts.kinds`);
    }
  }

  const signals = FILE_SIGNALS as readonly string[];
  for (const name of ['boostWhen', 'demoteWhen'] as const) {
    for (const signal of accepts[name] ?? []) {
      if (!signals.includes(signal)) {
        problems.push(`accepts.${name} entry "${signal}" is not a known file signal`);
      }
    }
  }
  const both = (accepts.boostWhen ?? []).filter((signal) => accepts.demoteWhen?.includes(signal));
  if (both.length > 0) {
    problems.push(`accepts.boostWhen and accepts.demoteWhen both list: ${both.join(', ')}`);
  }

  if (accepts.mustInclude) {
    if (!accepts.mixedKinds) problems.push('accepts.mustInclude needs accepts.mixedKinds: true');
    problems.push(...tokenProblems('accepts.mustInclude', accepts.mustInclude));
    for (const token of accepts.mustInclude) {
      if (isAcceptToken(token) && !tokensCover(kinds, token)) {
        problems.push(`accepts.mustInclude entry "${token}" is not covered by accepts.kinds`);
      }
    }
  }

  const known = TEXT_SIGNALS as readonly string[];
  for (const signal of text) {
    if (!known.includes(signal)) {
      problems.push(`accepts.text entry "${signal}" is not a known text signal`);
    }
  }
  if (new Set(text).size !== text.length) problems.push('accepts.text contains duplicates');
  return problems;
}

function limitsProblems(limits: ToolLimits, accepts: ToolAccepts | undefined): string[] {
  const problems: string[] = [];
  const known = ['maxInputBytes', 'maxTextBytes', 'maxFiles', 'maxTotalBytes', 'warnBytes'];
  for (const [key, value] of Object.entries(limits)) {
    if (!known.includes(key)) {
      problems.push(`limits.${key} is not a limit. Known limits: ${known.join(', ')}`);
    } else if (!isWhole(value) || value < 1) {
      problems.push(`limits.${key} must be a whole number, 1 or more`);
    }
  }
  if (problems.length > 0) return problems;

  const takesFiles = (accepts?.kinds ?? []).length > 0;
  for (const key of ['maxInputBytes', 'maxFiles', 'maxTotalBytes', 'warnBytes'] as const) {
    if (limits[key] !== undefined && !takesFiles) {
      problems.push(
        `limits.${key} is about files, but the tool declares no accepts.kinds (for text, use limits.maxTextBytes)`,
      );
    }
  }
  if (limits.maxTextBytes !== undefined && limits.maxTextBytes > MAX_TEXT_BYTES) {
    problems.push(
      `limits.maxTextBytes may be at most ${MAX_TEXT_BYTES} (32 MiB): a text area cannot hold more`,
    );
  }
  if (limits.maxFiles !== undefined && accepts) {
    if (limits.maxFiles < (accepts.minFiles ?? 1)) {
      problems.push('limits.maxFiles is below accepts.minFiles, so the tool could never run');
    }
    if (accepts.maxFiles !== undefined && limits.maxFiles > accepts.maxFiles) {
      problems.push('limits.maxFiles is above accepts.maxFiles');
    }
  }
  if (
    limits.warnBytes !== undefined &&
    limits.maxInputBytes !== undefined &&
    limits.warnBytes >= limits.maxInputBytes
  ) {
    problems.push('limits.warnBytes must be below limits.maxInputBytes, or it can never show');
  }
  if (
    limits.maxTotalBytes !== undefined &&
    limits.maxInputBytes !== undefined &&
    limits.maxTotalBytes < limits.maxInputBytes
  ) {
    problems.push('limits.maxTotalBytes is below limits.maxInputBytes');
  }
  return problems;
}

/**
 * Claims a tool's copy may not make once a flag says otherwise. The page adds
 * the honest statement itself; these only stop boilerplate contradicting it.
 */
const CONTRADICTIONS: { flag: 'network' | 'persists'; pattern: RegExp; claim: string }[] = [
  { flag: 'network', pattern: /\bworks? offline\b/i, claim: 'that it works offline' },
  {
    flag: 'network',
    pattern: /\bwithout (?:an? |any )?(?:internet|network)(?: connection)?\b/i,
    claim: 'that it needs no connection',
  },
  {
    flag: 'network',
    pattern: /\bno (?:network|internet) (?:requests?|connection|access)\b/i,
    claim: 'that it makes no network requests',
  },
  {
    flag: 'network',
    pattern: /\bnever leaves? (?:your|this|the) (?:device|browser|computer|tab)\b/i,
    claim: 'that nothing leaves the device',
  },
  {
    flag: 'network',
    pattern:
      /\bnothing (?:is |gets )?(?:ever )?(?:uploaded|sent|transmitted)\b(?! to (?:this|our))/i,
    claim: 'that nothing is sent',
  },
  {
    flag: 'persists',
    pattern: /\bnothing (?:is |gets )?(?:ever )?(?:stored|saved|kept|remembered)\b/i,
    claim: 'that nothing is stored',
  },
  {
    flag: 'persists',
    pattern: /\b(?:never|not) (?:stored|saved|kept|remembered)\b/i,
    claim: 'that nothing is stored',
  },
];

function flagProblems(flags: ToolFlags, copy: string): string[] {
  const problems: string[] = [];
  for (const [key, value] of Object.entries(flags)) {
    if (!(TOOL_FLAGS as readonly string[]).includes(key)) {
      problems.push(`flags.${key} is not a flag. Known flags: ${TOOL_FLAGS.join(', ')}`);
    } else if (typeof value !== 'boolean') {
      problems.push(`flags.${key} must be true or false`);
    }
  }
  if (flags.needsIsolation) {
    problems.push(
      'flags.needsIsolation is set, but the site is not cross-origin isolated (it sends no Cross-Origin-Embedder-Policy header), so SharedArrayBuffer is never available. Ask for that platform change first.',
    );
  }
  for (const { flag, pattern, claim } of CONTRADICTIONS) {
    if (flags[flag] && pattern.test(copy)) {
      problems.push(
        `flags.${flag} is set, but the copy claims ${claim} ("${pattern.exec(copy)?.[0]}")`,
      );
    }
  }
  return problems;
}

/**
 * Returns every problem found in a tool's meta, looking at that meta alone.
 * An empty array means valid. `expected` is where the folder actually lives.
 * A preset is checked against its host by `validatePreset`.
 */
export function validateToolMeta(
  meta: ToolMeta,
  expected: { category: string; slug: string },
  options: { siteName?: string } = {},
): string[] {
  const problems: (string | null)[] = [];
  const preset = isPreset(meta);

  if (meta.slug !== expected.slug) {
    problems.push(`slug "${meta.slug}" must equal the folder name "${expected.slug}"`);
  }
  if (meta.category !== expected.category) {
    problems.push(
      `category "${meta.category}" must equal the parent folder "${expected.category}"`,
    );
  }
  if (!SLUG.test(meta.slug)) problems.push('slug must be kebab-case');
  if (!(CATEGORY_IDS as readonly string[]).includes(meta.category)) {
    problems.push(`category "${meta.category}" is not a known category id`);
  }

  problems.push(lengthProblem('title', meta.title, 3, 60));
  if (/[.!?:;,]$/.test(meta.title.trim())) problems.push('title must not end with punctuation');
  problems.push(titleCaseProblem(meta.title));
  // The description is also the page's meta description, so it keeps the search-snippet range.
  problems.push(
    lengthProblem('description', meta.description, DESCRIPTION_LENGTH.min, DESCRIPTION_LENGTH.max),
  );
  if (!/[.!?]$/.test(meta.description.trim())) problems.push('description must be a full sentence');
  problems.push(lengthProblem('intro', meta.intro, 120, 900));

  problems.push(countProblem('keywords', meta.keywords, 3, 24));
  const seen = new Set<string>();
  for (const keyword of meta.keywords ?? []) {
    if (keyword !== keyword.toLowerCase().trim()) {
      problems.push(`keyword "${keyword}" must be lowercase with no surrounding spaces`);
    }
    if (seen.has(keyword)) problems.push(`keyword "${keyword}" is listed twice`);
    seen.add(keyword);
  }

  const self = `${expected.category}/${expected.slug}`;
  const related = meta.related;
  if (related !== undefined || !preset) {
    problems.push(countProblem('related', related ?? [], 2, 8));
    for (const id of related ?? []) {
      if (!TOOL_ID.test(id)) problems.push(`related entry "${id}" must look like "category/slug"`);
      else if (!(CATEGORY_IDS as readonly string[]).includes(id.split('/')[0] ?? '')) {
        problems.push(`related entry "${id}" uses an unknown category`);
      }
      if (id === self) problems.push('related must not include the tool itself');
    }
    if (new Set(related).size !== (related ?? []).length) {
      problems.push('related contains duplicates');
    }
  }

  const howItWorks = meta.howItWorks;
  if (howItWorks !== undefined || !preset) {
    problems.push(countProblem('howItWorks', howItWorks ?? [], 2, 6));
    for (const step of howItWorks ?? []) {
      problems.push(lengthProblem('howItWorks entry', step, 20, 320));
    }
  }

  problems.push(countProblem('faq', meta.faq, 2, 6));
  for (const item of meta.faq ?? []) {
    if (!item.q.trim().endsWith('?')) problems.push(`faq question "${item.q}" must end with "?"`);
    problems.push(lengthProblem(`faq answer to "${item.q}"`, item.a, 20, 600));
  }

  const copy = [
    meta.title,
    meta.description,
    meta.intro,
    ...(howItWorks ?? []),
    ...(meta.faq ?? []).flatMap((item) => [item.q, item.a]),
  ];

  // Scaffolded copy is marked with a capitalised "TODO", and the scaffold's
  // lowercase keywords and related ids are its exact wording. It must never
  // reach a build. A to-do tool may say "todo" in lowercase or "Todo".
  const placeholders = [
    ...copy,
    ...(meta.keywords ?? []),
    ...(related ?? []),
    meta.accepts?.action ?? '',
    ...(meta.accepts?.kinds ?? []),
    ...(meta.produces?.kinds ?? []),
    meta.preset?.of ?? '',
  ].filter(
    (text) =>
      /\bTODO\b/.test(text) ||
      /^(?:add synonyms|and related terms)$/.test(text) ||
      /\/todo-(?:first|second)-related-tool$/.test(text),
  ).length;
  if (placeholders > 0) {
    problems.push(
      `${placeholders} placeholder ${placeholders === 1 ? 'entry' : 'entries'} still say "TODO": write the real copy`,
    );
  }

  if (options.siteName) {
    const name = options.siteName.toLowerCase();
    if (copy.join(' ').toLowerCase().includes(name)) {
      problems.push(
        `copy must not contain the site name "${options.siteName}" (it is a placeholder); say "this tool" or "this site"`,
      );
    }
  }

  if (meta.accepts) problems.push(...acceptsProblems(meta.accepts, meta.title));
  if (meta.produces) {
    const kinds = meta.produces.kinds ?? [];
    if (kinds.length === 0) problems.push('produces.kinds needs at least one entry');
    problems.push(...tokenProblems('produces.kinds', kinds));
  }
  if (meta.limits) problems.push(...limitsProblems(meta.limits, meta.accepts));

  if (preset) {
    if ((meta as { flags?: unknown }).flags !== undefined) {
      problems.push('a preset must not declare flags: it runs its host, so it has the host’s');
    }
    const { of, values } = meta.preset;
    if (typeof of !== 'string' || !TOOL_ID.test(of)) {
      problems.push(`preset.of "${String(of)}" must look like "category/slug"`);
    } else if (of === self) {
      problems.push('preset.of must not be the tool itself');
    }
    if (typeof values !== 'object' || values === null || Array.isArray(values)) {
      problems.push('preset.values must be an object of field values');
    } else {
      for (const [key, value] of Object.entries(values)) {
        if (!['string', 'number', 'boolean'].includes(typeof value)) {
          problems.push(`preset.values.${key} must be a string, a number or a boolean`);
        }
      }
    }
  } else if (meta.flags) {
    problems.push(...flagProblems(meta.flags, copy.join(' ')));
  }

  return problems.filter((problem): problem is string => problem !== null);
}

/** Why a value cannot be a field's starting value, or null when it can. */
export function fieldValueProblem(definition: Field, value: unknown): string | null {
  switch (definition.kind) {
    case 'toggle':
      return typeof value === 'boolean' ? null : 'must be true or false';
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a number';
      if (definition.min !== undefined && value < definition.min) {
        return `must be at least ${definition.min}`;
      }
      if (definition.max !== undefined && value > definition.max) {
        return `must be at most ${definition.max}`;
      }
      return null;
    }
    case 'select': {
      const choices = definition.options.map((option) => option.value);
      return typeof value === 'string' && choices.includes(value)
        ? null
        : `must be one of: ${choices.join(', ')}`;
    }
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
        ? null
        : 'must be a color written as #rrggbb';
    case 'text':
      if (typeof value !== 'string') return 'must be text';
      return definition.maxLength && value.length > definition.maxLength
        ? `must be at most ${definition.maxLength} characters`
        : null;
  }
}

/** Lowercase words only, so punctuation and spacing do not hide a copy. */
function normaliseCopy(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Share of three-word runs two texts have in common, from 0 to 1. */
export function copySimilarity(a: string, b: string): number {
  const runs = (text: string) => {
    const words = normaliseCopy(text);
    const out = new Set<string>();
    for (let index = 0; index + 2 < words.length; index += 1) {
      out.add(`${words[index]} ${words[index + 1]} ${words[index + 2]}`);
    }
    if (out.size === 0 && words.length > 0) out.add(words.join(' '));
    return out;
  };
  const first = runs(a);
  const second = runs(b);
  if (first.size === 0 || second.size === 0) return 0;
  let shared = 0;
  for (const run of first) if (second.has(run)) shared += 1;
  return shared / (first.size + second.size - shared);
}

/** Above this share of common three-word runs, two texts count as the same copy. */
const DUPLICATE_COPY = 0.6;

/**
 * Checks a preset against the tool it points at. `host` is that tool's meta
 * (undefined when no such folder exists) and `fields` the host's option
 * fields, from its options.ts.
 */
export function validatePreset(
  meta: PresetToolMeta,
  host: { meta: ToolMeta | undefined; fields: Fields | undefined },
): string[] {
  const { of, values } = meta.preset;
  if (!host.meta) {
    return [`preset.of "${of}" is not a tool: there is no src/tools/${of}/`];
  }
  if (isPreset(host.meta)) {
    return [
      `preset.of "${of}" is itself a preset of ${host.meta.preset.of}: point at that tool instead`,
    ];
  }

  const problems: string[] = [];
  const entries = Object.entries(values ?? {});
  if (!host.fields) {
    if (entries.length > 0) {
      problems.push(
        `the host ${of} has no options.ts exporting "fields", so preset.values cannot be checked`,
      );
    }
  } else {
    for (const [key, value] of entries) {
      const definition = host.fields[key];
      if (!definition) {
        problems.push(
          `preset.values.${key} is not an option of ${of}. Its options: ${Object.keys(host.fields).join(', ') || 'none'}`,
        );
        continue;
      }
      const problem = fieldValueProblem(definition, value);
      if (problem) {
        problems.push(`preset.values.${key} ${problem} (it is ${JSON.stringify(value)})`);
      } else if (coerceValue(definition, value) !== value) {
        problems.push(`preset.values.${key} is not kept as written by ${of}`);
      }
    }
  }

  const same = (a: string, b: string) => normaliseCopy(a).join(' ') === normaliseCopy(b).join(' ');
  if (same(meta.title, host.meta.title)) problems.push(`title is the same as its host's (${of})`);
  for (const key of ['description', 'intro'] as const) {
    if (same(meta[key], host.meta[key])) {
      problems.push(`${key} is the same as its host's (${of}): a preset needs copy of its own`);
    } else if (copySimilarity(meta[key], host.meta[key]) > DUPLICATE_COPY) {
      problems.push(
        `${key} is nearly the same as its host's (${of}): write it for this route, do not adapt the host's`,
      );
    }
  }
  const hostAnswers = host.meta.faq.map((item) => normaliseCopy(item.a).join(' '));
  const copied = meta.faq.filter((item) => hostAnswers.includes(normaliseCopy(item.a).join(' ')));
  if (copied.length > 0) {
    problems.push(
      `${copied.length} faq ${copied.length === 1 ? 'answer is' : 'answers are'} copied from its host (${of})`,
    );
  }
  const hostKeywords = new Set(host.meta.keywords);
  if (meta.keywords.length > 0 && meta.keywords.every((keyword) => hostKeywords.has(keyword))) {
    problems.push(
      `keywords add nothing to its host's (${of}): list what people type for this route`,
    );
  }

  const hostKinds = host.meta.accepts?.kinds ?? [];
  if (host.meta.accepts && !meta.accepts) {
    problems.push(
      `the host ${of} declares accepts, so this preset needs its own (its own action and kinds)`,
    );
  }
  if (meta.accepts && hostKinds.length > 0) {
    for (const token of meta.accepts.kinds) {
      if (isAcceptToken(token) && !tokensCover(hostKinds, token)) {
        problems.push(`accepts.kinds entry "${token}" is not something the host ${of} accepts`);
      }
    }
  }
  if (meta.accepts && meta.accepts.kinds.length > 0 && hostKinds.length === 0) {
    problems.push(`accepts.kinds names files, but the host ${of} accepts none`);
  }
  if (meta.accepts && host.meta.accepts) {
    const hostAccepts = host.meta.accepts;
    if ((meta.accepts.minFiles ?? 1) < (hostAccepts.minFiles ?? 1)) {
      problems.push(
        `accepts.minFiles is below its host's (${of} needs at least ${hostAccepts.minFiles ?? 1})`,
      );
    }
    if (hostAccepts.maxFiles !== undefined) {
      if (meta.accepts.maxFiles === undefined) {
        problems.push(
          `accepts.maxFiles is missing: the host ${of} takes at most ${hostAccepts.maxFiles}`,
        );
      } else if (meta.accepts.maxFiles > hostAccepts.maxFiles) {
        problems.push(
          `accepts.maxFiles is above its host's (${of} takes at most ${hostAccepts.maxFiles})`,
        );
      }
    }
    const hostText = new Set<string>(hostAccepts.text ?? []);
    for (const signal of meta.accepts.text ?? []) {
      if (!hostText.has(signal)) {
        problems.push(`accepts.text entry "${signal}" is not text the host ${of} recognises`);
      }
    }
  }
  const hostProduces = host.meta.produces?.kinds ?? [];
  for (const token of meta.produces?.kinds ?? []) {
    if (isAcceptToken(token) && !tokensCover(hostProduces, token)) {
      problems.push(`produces.kinds entry "${token}" is not something the host ${of} makes`);
    }
  }
  // Against the host's effective limits, so a preset cannot raise one the host
  // leaves at its default either.
  const ceilings = resolveLimits(host.meta.limits, host.meta.accepts);
  for (const [key, value] of Object.entries(meta.limits ?? {})) {
    const ceiling = ceilings[key as keyof ToolLimits];
    if (typeof ceiling === 'number' && typeof value === 'number' && value > ceiling) {
      problems.push(`limits.${key} is above its host's (${of} allows ${ceiling})`);
    }
  }
  return problems;
}
