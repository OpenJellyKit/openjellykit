/**
 * Category id -> hue, handed to client components as a prop by the server
 * page that renders them (see `categoryHues` in content/categories.ts).
 *
 * Client components take the hues this way rather than importing the category
 * list, whose names and descriptions would otherwise ride along in the page's
 * JavaScript.
 */
export type CategoryHues = Readonly<Record<string, number>>;

const FALLBACK_HUE = 250;

/** The hue for a tool id such as `pdf/merge-pdf`. */
export function hueOf(hues: CategoryHues, id: string): number {
  return hues[id.split('/')[0] ?? ''] ?? FALLBACK_HUE;
}
