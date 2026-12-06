import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** A named size as it is written out: `{ name: 'space-4', value: '1rem' }`. */
export type NamedLength = { name: string; value: string };

const TOKEN_PREFIX = /^[a-z][a-z0-9-]*$/;

/**
 * Checks and trims a variable name prefix. Only lowercase ASCII letters,
 * digits and hyphens, starting with a letter, so the same name works as a CSS
 * custom property, an SCSS variable and a JSON key.
 */
export function tokenPrefix(prefix: string): string {
  const trimmed = prefix.trim();
  if (!TOKEN_PREFIX.test(trimmed)) throw new ToolError(s.badPrefix);
  return trimmed;
}

/** `prefix-2`, or `prefix-n2` below zero: a hyphen followed by a minus is easy to misread. */
export function stepName(prefix: string, step: number): string {
  return step < 0 ? code`${prefix}-n${-step}` : code`${prefix}-${step}`;
}

export function cssCustomProperties(entries: readonly NamedLength[]): string {
  return [':root {', ...entries.map((entry) => code`  --${entry.name}: ${entry.value};`), '}'].join(
    '\n',
  );
}

export function scssVariables(entries: readonly NamedLength[]): string {
  return entries.map((entry) => code`$${entry.name}: ${entry.value};`).join('\n');
}

/** Design tokens in the W3C community group format: `$value` with `$type: dimension`. */
export function designTokens(entries: readonly NamedLength[]): string {
  const tokens = Object.create(null) as Record<string, { $value: string; $type: string }>;
  for (const entry of entries) tokens[entry.name] = { $value: entry.value, $type: 'dimension' };
  return JSON.stringify(tokens, null, 2);
}
