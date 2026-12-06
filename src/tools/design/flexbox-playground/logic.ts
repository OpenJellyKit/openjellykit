import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const MAX_ITEMS = 12;

export const ALIGN_SELF = [
  'auto',
  'flex-start',
  'flex-end',
  'center',
  'baseline',
  'stretch',
] as const;
export type AlignSelf = (typeof ALIGN_SELF)[number];

/** What one flex item sets for itself. */
export type Item = {
  grow: number;
  shrink: number;
  basis: string;
  order: number;
  alignSelf: AlignSelf;
};

export const DEFAULT_ITEM: Readonly<Item> = {
  grow: 0,
  shrink: 1,
  basis: 'auto',
  order: 0,
  alignSelf: 'auto',
};

const NUMBER = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const BASIS = new RegExp(
  String.raw`^(?:auto|content|0|${NUMBER}(?:px|em|rem|%|vw|vh|ch|ex|cm|mm|in|pt|pc))$`,
  'i',
);

/** A flex-basis value, lower-cased, or a ToolError saying what is accepted. */
export function checkBasis(text: string): string {
  const value = text.trim().toLowerCase();
  if (value.length > 20 || !BASIS.test(value)) {
    throw new ToolError(s.badBasis, { detail: s.badBasisDetail });
  }
  return value;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function isDefault(item: Item): boolean {
  return (
    item.grow === DEFAULT_ITEM.grow &&
    item.shrink === DEFAULT_ITEM.shrink &&
    item.basis === DEFAULT_ITEM.basis &&
    item.order === DEFAULT_ITEM.order &&
    item.alignSelf === DEFAULT_ITEM.alignSelf
  );
}

/**
 * Reads the compact per-item settings kept in the page address:
 * `2:g1,b120px;4:o-1,acenter` sets grow 1 and basis 120px on item 2, and order
 * -1 and align-self center on item 4. Anything unreadable is skipped, since the
 * text is only ever written by this tool or edited by hand in a link.
 */
export function parseItems(text: string): Map<number, Item> {
  const items = new Map<number, Item>();
  for (const entry of text.split(';')) {
    const match = /^(\d{1,2}):(.+)$/.exec(entry.trim());
    if (!match) continue;
    const index = Number(match[1]);
    if (index < 1 || index > MAX_ITEMS) continue;
    const item: Item = { ...DEFAULT_ITEM };
    for (const part of (match[2] ?? '').split(',')) {
      const key = part[0];
      const value = part.slice(1);
      if (key === 'g' && /^\d{1,2}$/.test(value)) item.grow = clampInt(Number(value), 0, 10);
      else if (key === 's' && /^\d{1,2}$/.test(value)) item.shrink = clampInt(Number(value), 0, 10);
      else if (key === 'o' && /^-?\d{1,2}$/.test(value))
        item.order = clampInt(Number(value), -12, 12);
      else if (key === 'a' && (ALIGN_SELF as readonly string[]).includes(value)) {
        item.alignSelf = value as AlignSelf;
      } else if (key === 'b') {
        try {
          item.basis = checkBasis(value);
        } catch {
          // An unreadable basis keeps the default.
        }
      }
    }
    if (!isDefault(item)) items.set(index, item);
  }
  return items;
}

/** The compact text for a set of items; items at their defaults are left out. */
export function serializeItems(items: ReadonlyMap<number, Item>): string {
  return [...items.entries()]
    .filter(([, item]) => !isDefault(item))
    .sort(([a], [b]) => a - b)
    .map(([index, item]) => {
      const parts: string[] = [];
      if (item.grow !== DEFAULT_ITEM.grow) parts.push(code`g${item.grow}`);
      if (item.shrink !== DEFAULT_ITEM.shrink) parts.push(code`s${item.shrink}`);
      if (item.basis !== DEFAULT_ITEM.basis) parts.push(code`b${item.basis}`);
      if (item.order !== DEFAULT_ITEM.order) parts.push(code`o${item.order}`);
      if (item.alignSelf !== DEFAULT_ITEM.alignSelf) parts.push(code`a${item.alignSelf}`);
      return code`${index}:${parts.join(',')}`;
    })
    .join(';');
}

/** The settings of one item (1-based). */
export function itemAt(text: string, index: number): Item {
  return parseItems(text).get(index) ?? { ...DEFAULT_ITEM };
}

/** New compact text with one item changed. */
export function withItem(text: string, index: number, change: Partial<Item>): string {
  const items = parseItems(text);
  items.set(index, { ...itemAt(text, index), ...change });
  return serializeItems(items);
}

/** New compact text with one item back at its defaults. */
export function withoutItem(text: string, index: number): string {
  const items = parseItems(text);
  items.delete(index);
  return serializeItems(items);
}

type Container = Pick<
  Options,
  'direction' | 'wrap' | 'justifyContent' | 'alignItems' | 'alignContent' | 'gap'
>;

/** The container's declarations as a property map, in the order they are written. */
export function containerProperties(options: Container): Record<string, string> {
  const properties: Record<string, string> = {
    display: 'flex',
    'flex-direction': options.direction,
    'flex-wrap': options.wrap,
    'justify-content': options.justifyContent,
    'align-items': options.alignItems,
  };
  if (options.wrap !== 'nowrap') properties['align-content'] = options.alignContent;
  properties.gap = options.gap === 0 ? '0' : code`${options.gap}px`;
  return properties;
}

/** The declarations one item needs beyond the defaults. */
export function itemProperties(item: Item): Record<string, string> {
  const properties: Record<string, string> = {};
  if (
    item.grow !== DEFAULT_ITEM.grow ||
    item.shrink !== DEFAULT_ITEM.shrink ||
    item.basis !== DEFAULT_ITEM.basis
  ) {
    properties.flex = code`${item.grow} ${item.shrink} ${item.basis}`;
  }
  if (item.order !== DEFAULT_ITEM.order) properties.order = String(item.order);
  if (item.alignSelf !== DEFAULT_ITEM.alignSelf) properties['align-self'] = item.alignSelf;
  return properties;
}

function rule(selector: string, properties: Record<string, string>): string {
  const body = Object.entries(properties)
    .map(([property, value]) => code`  ${property}: ${value};`)
    .join('\n');
  return code`${selector} {\n${body}\n}`;
}

export function buildCss(options: Container & Pick<Options, 'count' | 'items'>): string {
  const rules = [rule('.container', containerProperties(options))];
  const items = parseItems(options.items);
  for (const [index, item] of [...items.entries()].sort(([a], [b]) => a - b)) {
    if (index > options.count) continue;
    const properties = itemProperties(item);
    if (Object.keys(properties).length > 0) {
      rules.push(rule(code`.item:nth-child(${index})`, properties));
    }
  }
  return rules.join('\n\n');
}

export function buildHtml(count: number): string {
  const items = Array.from(
    { length: count },
    (_, index) => code`  <div class="item">${index + 1}</div>`,
  );
  return ['<div class="container">', ...items, '</div>'].join('\n');
}
