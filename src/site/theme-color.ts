/**
 * The colour browsers paint their own bars with (`<meta name="theme-color">`),
 * one per theme: the page's canvas colour.
 *
 * The layout declares both, scoped by `prefers-color-scheme`, which is right
 * while the visitor follows the system. Once they pick a theme on the site, a
 * meta of our own, unscoped and placed first, says the chosen one: browsers use
 * the first theme-color meta that applies. The boot script adds it before first
 * paint and `applyThemeColor` keeps it in step on every switch.
 */
export const THEME_COLORS = { light: '#fbfaf7', dark: '#0f1217' } as const;

/** Marks the meta that states the visitor's own choice. */
export const CHOSEN_THEME_COLOR_ATTR = 'data-theme-color';

/** Sets the browser's bar colour to a chosen theme, or back to the system's with null. */
export function applyThemeColor(theme: 'light' | 'dark' | null): void {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[${CHOSEN_THEME_COLOR_ATTR}]`);
  if (!theme) {
    meta?.remove();
    return;
  }
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.setAttribute(CHOSEN_THEME_COLOR_ATTR, '');
    document.head.insertBefore(meta, document.head.querySelector('meta[name="theme-color"]'));
  }
  meta.content = THEME_COLORS[theme];
}
