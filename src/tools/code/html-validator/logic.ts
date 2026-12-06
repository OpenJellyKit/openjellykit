import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

type RuleKey = Exclude<keyof Options, 'scope'>;

/** The rules this tool runs, in the order they are offered, with the name it shows for each. */
export const RULES: readonly { key: RuleKey; id: string; name: string; page: boolean }[] = [
  { key: 'doctypeFirst', id: 'doctype-first', name: s.ruleDoctypeFirst, page: true },
  { key: 'titleRequire', id: 'title-require', name: s.ruleTitleRequire, page: true },
  { key: 'htmlLangRequire', id: 'html-lang-require', name: s.ruleHtmlLangRequire, page: true },
  {
    key: 'metaCharsetRequire',
    id: 'meta-charset-require',
    name: s.ruleMetaCharsetRequire,
    page: true,
  },
  { key: 'tagPair', id: 'tag-pair', name: s.ruleTagPair, page: false },
  { key: 'idUnique', id: 'id-unique', name: s.ruleIdUnique, page: false },
  {
    key: 'attrNoDuplication',
    id: 'attr-no-duplication',
    name: s.ruleAttrNoDuplication,
    page: false,
  },
  { key: 'altRequire', id: 'alt-require', name: s.ruleAltRequire, page: false },
  { key: 'srcNotEmpty', id: 'src-not-empty', name: s.ruleSrcNotEmpty, page: false },
  { key: 'specCharEscape', id: 'spec-char-escape', name: s.ruleSpecCharEscape, page: false },
  { key: 'tagNoObsolete', id: 'tag-no-obsolete', name: s.ruleTagNoObsolete, page: false },
  {
    key: 'frameTitleRequire',
    id: 'frame-title-require',
    name: s.ruleFrameTitleRequire,
    page: false,
  },
  {
    key: 'inputRequiresLabel',
    id: 'input-requires-label',
    name: s.ruleInputRequiresLabel,
    page: false,
  },
];

/** At most this many findings are listed; the rest are counted. */
export const MAX_FINDINGS = 500;

/** The ids of the rules the options turn on. */
export function activeRules(options: Options): string[] {
  return RULES.filter((rule) => options[rule.key] && (!rule.page || options.scope === 'page')).map(
    (rule) => rule.id,
  );
}

/**
 * Makes the text safe to hand to the linter without changing a single position in it:
 * - every line break (CRLF, LF or a lone CR) becomes one LF, so line numbers count all three,
 *   and columns are unchanged because a line break only ever ends a line;
 * - comments that would switch the linter's rules from inside the file are defused, so the
 *   switches in this tool decide which rules run;
 * - a byte order mark becomes a space, which is what a browser makes of it.
 */
export function prepareHtml(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/^\uFEFF/, ' ')
    .replace(
      /<!--(\s*)h(tmlhint)/gi,
      (_all, space: string, rest: string) => `<!--${space}x${rest}`,
    );
}

export type Severity = 'error' | 'warning';

export type Finding = {
  line: number;
  column: number;
  rule: string;
  severity: Severity;
  message: string;
  excerpt: string;
};

export type LintResult = {
  findings: Finding[];
  total: number;
  errors: number;
  warnings: number;
  lines: number;
  rules: number;
};

type Hint = {
  type: string;
  message: string;
  raw: string;
  evidence: string;
  line: number;
  col: number;
  rule: { id: string };
};

/** The library's finding, in this tool's words. Its own sentence only supplies the details. */
export function describeHint(rule: string, message: string, raw: string): string {
  switch (rule) {
    case 'doctype-first':
      return s.doctypeFirst;
    case 'title-require':
      return /empty/.test(message) ? s.titleEmpty : s.titleMissing;
    case 'html-lang-require':
      if (/have a value/.test(message)) return s.langEmpty;
      if (/valid/.test(message)) return s.langInvalid;
      return s.langMissing;
    case 'meta-charset-require':
      return /empty/.test(message) ? s.charsetEmpty : s.charsetMissing;
    case 'tag-pair': {
      const missing =
        /missing: \[ (.*?) \], (start|open) tag match failed \[[\s\S]*\] on line (\d+)\.$/.exec(
          message,
        );
      if (missing?.[1] && missing[3]) {
        return missing[2] === 'open'
          ? s.tagNotClosedAtEnd(missing[1], missing[3])
          : s.tagNotClosed(missing[1], missing[3]);
      }
      if (/no start tag/.test(message) && raw) return s.tagNoStart(raw);
      return s.tagPairOther;
    }
    case 'id-unique': {
      const id = /\[ ([\s\S]*) \] must be unique/.exec(message)?.[1];
      return id === undefined ? s.ruleProblem(s.ruleIdUnique) : s.idDuplicate(id);
    }
    case 'attr-no-duplication': {
      const name = /\[ ([\s\S]*) \] was found/.exec(message)?.[1];
      return name === undefined ? s.ruleProblem(s.ruleAttrNoDuplication) : s.attrDuplicate(name);
    }
    case 'alt-require': {
      const selector = /alt attribute of (\S+) must have a value/.exec(message)?.[1];
      return selector ? s.altEmpty(selector) : s.altMissing;
    }
    case 'src-not-empty': {
      const parts = /\[ (\S+) \] of the tag \[ (\S+) \]/.exec(message);
      return parts?.[1] && parts[2]
        ? s.srcEmpty(parts[1], parts[2])
        : s.ruleProblem(s.ruleSrcNotEmpty);
    }
    case 'spec-char-escape': {
      const char = /\[ ([<>]) \]/.exec(message)?.[1];
      if (char === '<') return s.specChar(char, code`&lt;`);
      if (char === '>') return s.specChar(char, code`&gt;`);
      return s.ruleProblem(s.ruleSpecCharEscape);
    }
    case 'tag-no-obsolete': {
      const tag = /tag \[ (\S+) \]/.exec(message)?.[1];
      return tag ? s.obsolete(tag) : s.ruleProblem(s.ruleTagNoObsolete);
    }
    case 'frame-title-require': {
      const tag = /<(\w+)>/.exec(message)?.[1];
      return tag ? s.frameTitle(tag) : s.ruleProblem(s.ruleFrameTitleRequire);
    }
    case 'input-requires-label':
      return s.inputNoLabel;
    default:
      return s.ruleProblem(ruleName(rule));
  }
}

/** The name this tool shows for a rule id. */
export function ruleName(id: string): string {
  return RULES.find((rule) => rule.id === id)?.name ?? id;
}

const EXCERPT_BEFORE = 20;
const EXCERPT_LENGTH = 72;

/** A short piece of the line around the column, with invisible control characters made visible. */
export function excerptAt(line: string, column: number): string {
  const start = Math.max(0, column - 1 - EXCERPT_BEFORE);
  const end = start + EXCERPT_LENGTH;
  let piece = line
    .slice(start, end)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '\uFFFD');
  piece = piece.replace(/\t/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${piece}${end < line.length ? '…' : ''}`;
}

/**
 * The linter counts columns in UTF-16 code units, where an emoji takes two. Count characters, as a
 * person reading the line does. Findings come in order of line and column, so the count is carried
 * from one finding to the next on the same line: hundreds of findings on a line of a megabyte cost
 * one pass over it, not one each. A column before the cursor (never expected) starts the line over.
 */
const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

export function characterColumns(): (line: string, column: number) => number {
  let current: string | null = null;
  let offset = 0;
  let characters = 0;
  return (line, column) => {
    const target = Math.min(Math.max(0, column - 1), line.length);
    if (line !== current || target < offset) {
      current = line;
      offset = 0;
      characters = 0;
    }
    while (offset < target) {
      const code = line.charCodeAt(offset);
      const next = line.charCodeAt(offset + 1);
      const pair = isHighSurrogate(code) && isLowSurrogate(next);
      offset += pair && offset + 1 < target ? 2 : 1;
      characters += 1;
    }
    const result = characters + 1;
    // Stopped between the halves of a pair: the next column on this line is counted afresh.
    if (
      offset > 0 &&
      isHighSurrogate(line.charCodeAt(offset - 1)) &&
      isLowSurrogate(line.charCodeAt(offset))
    ) {
      current = null;
    }
    return result;
  };
}

function countLines(text: string): number {
  let lines = 1;
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) {
    lines += 1;
  }
  return lines;
}

/**
 * Lints HTML as text with the chosen rules. The HTML is parsed by the linter's own tokenizer: it
 * is never rendered, inserted into the page or fetched.
 */
export async function lintHtml(
  text: string,
  ruleIds: readonly string[],
  limit = MAX_FINDINGS,
): Promise<LintResult> {
  const html = prepareHtml(text);
  const lines = countLines(html);
  const known = ruleIds.filter((id) => RULES.some((rule) => rule.id === id));
  if (known.length === 0) {
    return { findings: [], total: 0, errors: 0, warnings: 0, lines, rules: 0 };
  }
  const { HTMLHint } = await import('htmlhint/dist/core/core.js');
  // A fresh object each time: the linter may write to the rule set it is given.
  const ruleset: Record<string, boolean> = {};
  for (const id of known) ruleset[id] = true;
  const hints = HTMLHint.verify(html, ruleset) as unknown as Hint[];

  let errors = 0;
  for (const hint of hints) if (hint.type === 'error') errors += 1;
  const ordered = [...hints].sort((a, b) => a.line - b.line || a.col - b.col);
  const characterColumn = characterColumns();
  const findings = ordered.slice(0, limit).map((hint): Finding => ({
    line: hint.line,
    column: characterColumn(hint.evidence, hint.col),
    rule: hint.rule.id,
    severity: hint.type === 'error' ? 'error' : 'warning',
    message: describeHint(hint.rule.id, hint.message, hint.raw),
    excerpt: excerptAt(hint.evidence, hint.col),
  }));
  return {
    findings,
    total: hints.length,
    errors,
    warnings: hints.length - errors,
    lines,
    rules: known.length,
  };
}

/** The result as a readout: a summary, the counts, and a table of findings. */
export function lintReadout(result: LintResult): Readout {
  const stats = {
    kind: 'stats' as const,
    stats: [
      { label: s.statErrors, value: formatNumber(result.errors, 0) },
      { label: s.statWarnings, value: formatNumber(result.warnings, 0) },
      { label: s.statLines, value: formatNumber(result.lines, 0) },
      { label: s.statRules, value: formatNumber(result.rules, 0) },
    ],
  };
  const standard = { kind: 'note' as const, tone: 'neutral' as const, text: s.notStandard };
  if (result.rules === 0) {
    return { summary: { tone: 'warn', text: s.noRules }, sections: [standard] };
  }
  if (result.total === 0) {
    return { summary: { tone: 'ok', text: s.clean(result.rules) }, sections: [stats, standard] };
  }
  return {
    summary: {
      tone: result.errors > 0 ? 'danger' : 'warn',
      text: s.found(result.total, result.errors, result.warnings),
    },
    sections: [
      stats,
      ...(result.total > result.findings.length
        ? [
            {
              kind: 'note' as const,
              tone: 'info' as const,
              text: s.truncated(result.findings.length, result.total),
            },
          ]
        : []),
      {
        kind: 'table',
        columns: [s.colLine, s.colColumn, s.colSeverity, s.colRule, s.colProblem, s.colCode],
        rows: result.findings.map((finding) => [
          String(finding.line),
          String(finding.column),
          finding.severity === 'error' ? s.error : s.warning,
          ruleName(finding.rule),
          finding.message,
          finding.excerpt,
        ]),
        numeric: [0, 1],
      },
      standard,
    ],
  };
}
