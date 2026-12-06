import { code } from '@/lib/strings';
import { s } from './strings';
import { TEMPLATES, type Template } from './templates';

export type Gitignore = {
  text: string;
  /** Templates that contributed (custom patterns count as one when present). */
  sections: number;
  /** Pattern lines written, not counting headings. */
  patterns: number;
  /** Pattern lines left out because an earlier section already had them. */
  removed: number;
};

function heading(label: string): string {
  return code`# ${label}`;
}

/**
 * Whether repeating `pattern` could ignore again something that the negation
 * `!negated` re-included. Errs towards yes: anything it cannot read for sure
 * (character classes, `?`, `**`, a negation with wildcards) counts as a match.
 */
function mayReignore(pattern: string, negated: string): boolean {
  if (pattern.startsWith('!')) return false;
  if (/[[?\\]|\*\*/.test(pattern) || /[*?[\\]/.test(negated)) return true;
  const body = pattern.replace(/^\//, '').replace(/\/$/, '');
  const path = negated.replace(/^\//, '').replace(/\/$/, '');
  const glob = body
    .split('*')
    .map((part) => part.replace(/[.+^${}()|\]]/g, '\\$&'))
    .join('[^/]*');
  const anchored = body.includes('/') ? `^${glob}` : `^(?:.*/)?${glob}`;
  return new RegExp(`${anchored}(?:/.*)?$`).test(path);
}

/**
 * Combines the chosen templates, in the fixed order of the catalogue, with the
 * person's own patterns last. A pattern that has already appeared is left out
 * unless a negation came between them (only then would a later copy change
 * anything), as is a section left with no patterns.
 * Comments in the person's own lines are kept as written.
 */
export function buildGitignore(selected: Iterable<string>, custom = ''): Gitignore {
  const chosen = new Set(selected);
  /** Each pattern written, with how many negations had been written before it. */
  const seen = new Map<string, number>();
  const negations: string[] = [];
  const blocks: string[] = [];
  let patterns = 0;
  let removed = 0;

  const addSection = (label: string, lines: readonly string[]) => {
    const kept: string[] = [];
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (line.trim() === '') continue;
      if (line.startsWith('#')) {
        kept.push(line);
        continue;
      }
      const since = seen.get(line);
      if (
        since !== undefined &&
        !negations.slice(since).some((negated) => mayReignore(line, negated))
      ) {
        removed += 1;
        continue;
      }
      if (line.startsWith('!')) negations.push(line.slice(1));
      seen.set(line, negations.length);
      kept.push(line);
      patterns += 1;
    }
    if (kept.some((line) => !line.startsWith('#')))
      blocks.push([heading(label), ...kept].join('\n'));
  };

  for (const template of TEMPLATES) {
    if (chosen.has(template.id)) addSection(template.label, template.lines);
  }
  addSection(s.customSection, custom.replace(/\r\n?/g, '\n').split('\n'));

  return {
    text: blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '',
    sections: blocks.length,
    patterns,
    removed,
  };
}

/** Templates whose name, id or aliases contain every word of the query. */
export function filterTemplates(
  query: string,
  templates: readonly Template[] = TEMPLATES,
): Template[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...templates];
  return templates.filter((template) => {
    const haystack = `${template.label} ${template.id} ${template.aliases ?? ''}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
