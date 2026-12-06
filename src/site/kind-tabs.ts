import { categoryHues } from '@/content/categories';
import { kindsForToken, type AcceptToken, type FileFamily } from '@/lib/file-kinds';

/*
 * The index tabs along the top of the drop target: one per family of file the
 * site has a tool for, like the tabs of a drawer of folders. They are how the
 * drop target says "many kinds of file" without a picture of one.
 *
 * This reads the kind table, which no page's script may carry: the tabs are
 * worked out on the server, and the launcher, which loads the table anyway,
 * uses the same hues for the files it shows.
 */

/** Families in the order people meet them, each with the category whose hue it wears. */
const TAB_ORDER: readonly (readonly [FileFamily, category: string])[] = [
  ['pdf', 'pdf'],
  ['image', 'image'],
  ['video', 'media'],
  ['audio', 'media'],
  ['document', 'pdf'],
  ['sheet', 'data'],
  ['data', 'data'],
  ['text', 'text'],
  ['code', 'code'],
  ['archive', 'files'],
  ['slides', 'business'],
  ['ebook', 'text'],
  ['font', 'design'],
  ['subtitle', 'media'],
  ['email', 'business'],
  ['model3d', 'design'],
  ['key', 'security'],
];

export type KindTab = { family: FileFamily; hue: number };

const HUE_CATEGORY = new Map<FileFamily, string>(TAB_ORDER);

/** The hue a family of file wears, on its tab and on a file of that family. */
export function familyHue(family: FileFamily): number {
  return categoryHues[HUE_CATEGORY.get(family) ?? 'files'] ?? 250;
}

/**
 * The tabs to show, given what every tool accepts. A family gets a tab only if
 * some tool names a kind in it: "any file at all" (`*`) is not a claim to
 * handle spreadsheets, so it earns no tab.
 */
export function kindTabs(accepted: Iterable<readonly AcceptToken[]>): KindTab[] {
  const families = new Set<FileFamily>();
  for (const tokens of accepted) {
    for (const token of tokens) {
      if (token === '*') continue;
      for (const kind of kindsForToken(token)) families.add(kind.family);
    }
  }
  return TAB_ORDER.filter(([family]) => families.has(family)).map(([family]) => ({
    family,
    hue: familyHue(family),
  }));
}
