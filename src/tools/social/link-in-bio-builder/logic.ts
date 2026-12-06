import { escapeHtml } from '@/engines/markdown';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const MAX_LINKS = 30;
export const AVATAR_SIZE = 240;

export type Link = { label: string; href: string };
export type ParsedLinks = { links: Link[]; problems: string[] };

const ALLOWED = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const PHONE = /^\+?[\d\s().-]{6,}$/;
/** Bounded, so a long line of digits cannot make the search slow. */
const PHONE_AT_END = /(?:^|[\s|:–—])(\+?[\d\s().-]{6,40})$/;
const DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;
const SEPARATOR_EDGE = /^[\s|:–—-]+|[\s|:–—-]+$/g;

/** A safe address for a token, or null when the token is not one. 'blocked' for a scheme we refuse. */
export function toHref(token: string): string | null | 'blocked' {
  const text = token.trim();
  if (!text) return null;
  if (SCHEME.test(text) && !/^[a-z0-9-]+\.[a-z]/i.test(text.split(':')[0] ?? '')) {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return null;
    }
    if (!ALLOWED.has(url.protocol)) return 'blocked';
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.hostname) return null;
    if ((url.protocol === 'mailto:' || url.protocol === 'tel:') && !url.pathname) return null;
    return url.href;
  }
  if (EMAIL.test(text)) return code`mailto:${text}`;
  if (DOMAIN.test(text)) {
    try {
      return new URL(code`https://${text}`).href;
    } catch {
      return null;
    }
  }
  return null;
}

/** A label for a link that came without one: the address without its scheme. */
export function labelFor(href: string): string {
  if (href.startsWith('mailto:')) return href.slice(7);
  if (href.startsWith('tel:')) return href.slice(4);
  return href.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

/**
 * One link per line: "Label | address", "Label address", or an address on its
 * own. The address is the last word of the line, or the whole line for a phone
 * number. Lines that hold no usable address are reported and left out.
 */
export function parseLinks(text: string): ParsedLinks {
  const links: Link[] = [];
  const problems: string[] = [];
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cut = line.search(/\S+$/);
    const last = line.slice(cut);
    let href = toHref(last);
    let label = line.slice(0, cut).replace(SEPARATOR_EDGE, '');
    if (href === null) {
      const phonePart = PHONE_AT_END.exec(line);
      const number = phonePart?.[1]?.trim() ?? '';
      if (PHONE.test(number) && number.replace(/\D/g, '').length >= 6) {
        href = code`tel:${number.replace(/[^\d+]/g, '')}`;
        label = line
          .slice(0, line.length - (phonePart?.[1]?.length ?? 0))
          .replace(SEPARATOR_EDGE, '');
      }
    }
    if (href === 'blocked') {
      problems.push(s.badScheme(line));
      continue;
    }
    if (href === null) {
      problems.push(s.noAddress(line));
      continue;
    }
    if (links.length === MAX_LINKS) {
      problems.push(s.tooManyLinks(MAX_LINKS));
      break;
    }
    links.push({ label: label || labelFor(href), href });
  }
  if (links.length === 0 && problems.length === 0) problems.push(s.noLinks);
  return { links, problems };
}

export type Colors = { page: string; text: string; button: string; buttonText: string };

export const THEMES: Record<Exclude<Options['theme'], 'custom'>, Colors> = {
  paper: {
    page: code`#f6f3ee`,
    text: code`#1f2328`,
    button: code`#ffffff`,
    buttonText: code`#1f2328`,
  },
  midnight: {
    page: code`#0f172a`,
    text: code`#e5e7eb`,
    button: code`#1e293b`,
    buttonText: code`#f8fafc`,
  },
  sunset: {
    page: code`#fde8d7`,
    text: code`#4a1d1f`,
    button: code`#b93a1d`,
    buttonText: code`#ffffff`,
  },
  forest: {
    page: code`#e8f0e6`,
    text: code`#1d3b2a`,
    button: code`#2f6b4f`,
    buttonText: code`#ffffff`,
  },
};

const HEX = /^#[0-9a-f]{6}$/i;
const safeColor = (value: string, fallback: string) => (HEX.test(value) ? value : fallback);

export function colorsFor(values: Options): Colors {
  if (values.theme !== 'custom') return THEMES[values.theme];
  const paper = THEMES.paper;
  return {
    page: safeColor(values.pageColor, paper.page),
    text: safeColor(values.textColor, paper.text),
    button: safeColor(values.buttonColor, paper.button),
    buttonText: safeColor(values.buttonTextColor, paper.buttonText),
  };
}

export const RADIUS: Record<Options['shape'], string> = {
  rounded: '12px',
  pill: '999px',
  square: '0',
};

export const FONTS: Record<Options['font'], string> = {
  sans: code`system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`,
  serif: code`Georgia, 'Times New Roman', Times, serif`,
  mono: code`ui-monospace, Menlo, Consolas, 'Courier New', monospace`,
};

/** Up to two capital letters from the name, for a page without a photo. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}

/** Only a JPEG or PNG data URL that this tool made can go into the page. */
export function isAvatarDataUrl(value: string): boolean {
  return /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(value);
}

/** Where to crop an image of the given size to a centred square. */
export function squareCrop(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}

/** The finished page: one HTML file with its style inside it and no scripts. */
export function buildPage(values: Options, links: readonly Link[], avatar: string | null): string {
  const colors = colorsFor(values);
  const name = values.name.trim();
  const title = escapeHtml(name || s.untitled);
  const bio = values.bio.trim();
  const photo =
    avatar && isAvatarDataUrl(avatar)
      ? code`<img class="avatar" src="${avatar}" width="${AVATAR_SIZE / 2}" height="${AVATAR_SIZE / 2}" alt="">`
      : name
        ? code`<div class="avatar initials" aria-hidden="true">${escapeHtml(initials(name))}</div>`
        : '';
  const items = links
    .map(
      (link) =>
        code`    <li><a href="${escapeHtml(link.href)}" rel="noopener">${escapeHtml(link.label)}</a></li>`,
    )
    .join('\n');
  return code`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${bio ? code`<meta name="description" content="${escapeHtml(bio.replace(/\s+/g, ' '))}">\n` : ''}<style>
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: ${colors.page}; color: ${colors.text}; font: 16px/1.5 ${FONTS[values.font]}; }
main { max-width: 34rem; margin: 0 auto; padding: 3rem 1.25rem; text-align: center; }
.avatar { display: block; width: 120px; height: 120px; margin: 0 auto 1rem; border-radius: 50%; object-fit: cover; }
.initials { display: flex; align-items: center; justify-content: center; background: ${colors.button}; color: ${colors.buttonText}; font-size: 2.5rem; font-weight: 700; }
h1 { margin: 0 0 0.5rem; font-size: 1.5rem; }
.bio { margin: 0 0 2rem; opacity: 0.85; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.875rem; }
a { display: block; padding: 0.95rem 1.25rem; border-radius: ${RADIUS[values.shape]}; background: ${colors.button}; color: ${colors.buttonText}; border: 2px solid ${colors.text}22; text-decoration: none; font-weight: 600; overflow-wrap: anywhere; }
a:hover { filter: brightness(0.95); }
a:focus-visible { outline: 3px solid ${colors.text}; outline-offset: 3px; }
</style>
</head>
<body>
<main>
  ${photo}
  <h1>${title}</h1>
${bio ? code`  <p class="bio">${escapeHtml(bio).replace(/\r?\n/g, '<br>')}</p>\n` : ''}  <ul>
${items}
  </ul>
</main>
</body>
</html>
`;
}

export function pageFileName(): string {
  return code`index.html`;
}
