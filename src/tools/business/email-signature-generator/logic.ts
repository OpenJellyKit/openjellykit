import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * A signature is built once as a small tree of elements with inline styles,
 * then written out two ways: as HTML for mail clients (`toHtml`) and as React
 * elements for the preview (in Tool.tsx). Both read the same tree, so the
 * preview cannot drift from what is copied.
 */
export type SigTag = 'table' | 'tbody' | 'tr' | 'td' | 'a' | 'span' | 'img' | 'br' | 'div';
export type SigNode = {
  tag: SigTag;
  style?: Readonly<Record<string, string>>;
  attrs?: Readonly<Record<string, string>>;
  children?: readonly (SigNode | string)[];
};

export type Signature = {
  root: SigNode;
  warnings: string[];
  /** The image address used, if any: the preview shows a placeholder for it. */
  photo: string | null;
};

const TEXT_COLOR = '#1f2933';
const MUTED_COLOR = '#52606d';

const FONTS = {
  sans: code`Arial, Helvetica, sans-serif`,
  serif: code`Georgia, 'Times New Roman', serif`,
} as const;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A web address the person typed, as an http(s) URL, or null if it is not one. */
export function webUrl(value: string, requireHttps = false): string | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/iu.test(trimmed) ? trimmed : code`https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && (requireHttps || url.protocol !== 'http:')) return null;
  if (!url.hostname.includes('.') || /\s/u.test(trimmed)) return null;
  return url.href;
}

/** How a URL is shown: without its scheme, a leading www. or a lone trailing slash. */
export function displayUrl(href: string): string {
  return href
    .replace(/^https?:\/\//u, '')
    .replace(/^www\./u, '')
    .replace(/\/$/u, '');
}

export function isEmail(value: string): boolean {
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/u.test(value.trim());
}

/** A tel: link for a phone number as written, keeping a leading + and the digits. */
export function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/gu, '').replace(/(?!^)\+/gu, '');
  return /\d{3,}/u.test(digits) ? code`tel:${digits}` : null;
}

/** Black or white, whichever reads better on the color (WCAG relative luminance). */
export function textColorOn(hex: string): string {
  const match = /^#([0-9a-f]{6})$/iu.exec(hex);
  if (!match) return '#ffffff';
  const value = Number.parseInt(match[1] ?? '000000', 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  // Contrast against white versus against black.
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

function safeColor(hex: string): string {
  return /^#[0-9a-f]{6}$/iu.test(hex) ? hex.toLowerCase() : '#0b6e69';
}

type Network = 'linkedin' | 'x' | 'github' | 'instagram' | 'facebook' | 'youtube';

const NETWORKS: readonly { key: Network; label: () => string; badge: string }[] = [
  { key: 'linkedin', label: () => s.networkLinkedin, badge: code`in` },
  { key: 'x', label: () => s.networkX, badge: code`X` },
  { key: 'github', label: () => s.networkGithub, badge: code`GH` },
  { key: 'instagram', label: () => s.networkInstagram, badge: code`IG` },
  { key: 'facebook', label: () => s.networkFacebook, badge: code`f` },
  { key: 'youtube', label: () => s.networkYoutube, badge: code`YT` },
];

const text = (content: string, style: Record<string, string>): SigNode => ({
  tag: 'span',
  style,
  children: [content],
});

const link = (href: string, content: string, style: Record<string, string>): SigNode => ({
  tag: 'a',
  attrs: { href },
  style: { ...style, 'text-decoration': 'none' },
  children: [content],
});

export function buildSignature(options: Options): Signature {
  const warnings: string[] = [];
  const accent = safeColor(options.accent);
  const font = FONTS[options.font];
  const base = { 'font-family': font, color: TEXT_COLOR };
  const lines: SigNode[] = [];
  const push = (node: SigNode) => {
    if (lines.length > 0) lines.push({ tag: 'br' });
    lines.push(node);
  };

  const name = options.name.trim();
  if (name === '') warnings.push(s.emptyWarning);
  else push(text(name, { ...base, 'font-size': '16px', 'font-weight': 'bold' }));

  const role = [options.jobTitle.trim(), options.company.trim()].filter(Boolean);
  if (role.length > 0) {
    const roleNodes: (SigNode | string)[] = [];
    const title = options.jobTitle.trim();
    const company = options.company.trim();
    if (title) roleNodes.push(text(title, { ...base, color: MUTED_COLOR }));
    if (title && company) roleNodes.push(text(code` | `, { ...base, color: MUTED_COLOR }));
    if (company) roleNodes.push(text(company, { ...base, color: accent, 'font-weight': 'bold' }));
    push({ tag: 'span', style: { ...base, 'font-size': '13px' }, children: roleNodes });
  }

  const small = { ...base, 'font-size': '13px' };
  const label = (letter: string) =>
    text(code`${letter} `, { ...small, color: accent, 'font-weight': 'bold' });

  const contact = (letter: string, value: string, href: string | null) => {
    const shown = href ? link(href, value, { ...small, color: TEXT_COLOR }) : text(value, small);
    push({ tag: 'span', style: small, children: [label(letter), shown] });
  };

  const phone = options.phone.trim();
  if (phone) contact(s.phoneLabel, phone, telHref(phone));
  const mobile = options.mobile.trim();
  if (mobile) contact(s.mobileLabel, mobile, telHref(mobile));
  const email = options.email.trim();
  if (email) {
    const valid = isEmail(email);
    if (!valid) warnings.push(s.badEmail(email));
    contact(s.emailLabel, email, valid ? code`mailto:${email}` : null);
  }
  const websiteText = options.website.trim();
  if (websiteText) {
    const href = webUrl(websiteText);
    if (href) contact(s.websiteLabel, displayUrl(href), href);
    else warnings.push(s.badLink(s.website, websiteText));
  }
  const address = options.address.trim();
  if (address) push(text(address, { ...small, color: MUTED_COLOR }));

  const socials: SigNode[] = [];
  for (const network of NETWORKS) {
    const value = options[network.key].trim();
    if (!value) continue;
    const href = webUrl(value);
    if (!href) {
      warnings.push(s.badLink(network.label(), value));
      continue;
    }
    if (options.socialStyle === 'badges') {
      socials.push({
        tag: 'a',
        attrs: { href, title: network.label() },
        style: {
          display: 'inline-block',
          'min-width': '14px',
          padding: '3px 5px',
          'margin-right': '4px',
          'border-radius': '4px',
          'background-color': accent,
          color: textColorOn(accent),
          'font-family': FONTS.sans,
          'font-size': '11px',
          'font-weight': 'bold',
          'line-height': '14px',
          'text-align': 'center',
          'text-decoration': 'none',
        },
        children: [network.badge],
      });
    } else {
      if (socials.length > 0) socials.push(text(code` · `, { ...small, color: MUTED_COLOR }));
      socials.push({
        ...link(href, network.label(), { ...small, color: accent }),
        attrs: { href, title: network.label() },
      });
    }
  }
  if (socials.length > 0) {
    if (lines.length > 0) lines.push({ tag: 'br' });
    lines.push({
      tag: 'div',
      style: { ...small, 'padding-top': '8px' },
      children: socials,
    });
  }

  let photo: string | null = null;
  const photoText = options.photoUrl.trim();
  if (photoText) {
    photo = webUrl(photoText, true);
    if (!photo) warnings.push(s.badPhotoUrl(photoText));
  }

  const details: SigNode = {
    tag: 'td',
    style: {
      ...base,
      'font-size': '13px',
      'line-height': '20px',
      'vertical-align': 'top',
      ...(photo && options.layout === 'side'
        ? { 'border-left': code`2px solid ${accent}`, 'padding-left': '14px' }
        : {}),
    },
    children: lines,
  };

  const size = String(Math.round(Math.min(160, Math.max(40, options.photoSize))));
  const image: SigNode | null = photo
    ? {
        tag: 'img',
        attrs: { src: photo, alt: name || options.company.trim(), width: size, height: size },
        style: {
          display: 'block',
          width: `${size}px`,
          height: `${size}px`,
          border: '0',
          'border-radius': options.photoShape === 'circle' ? '50%' : '6px',
        },
      }
    : null;

  const rows: SigNode[] = [];
  if (image && options.layout === 'side') {
    rows.push({
      tag: 'tr',
      children: [
        {
          tag: 'td',
          style: { 'vertical-align': 'top', 'padding-right': '14px' },
          children: [image],
        },
        details,
      ],
    });
  } else {
    if (image)
      rows.push({
        tag: 'tr',
        children: [{ tag: 'td', style: { 'padding-bottom': '10px' }, children: [image] }],
      });
    rows.push({ tag: 'tr', children: [details] });
  }

  const disclaimer = options.disclaimer.trim();
  if (disclaimer) {
    const parts: (SigNode | string)[] = [];
    disclaimer.split(/\r\n|\r|\n/u).forEach((line, index) => {
      if (index > 0) parts.push({ tag: 'br' });
      parts.push(line);
    });
    rows.push({
      tag: 'tr',
      children: [
        {
          tag: 'td',
          attrs: image && options.layout === 'side' ? { colspan: '2' } : {},
          style: {
            ...base,
            color: MUTED_COLOR,
            'font-size': '11px',
            'line-height': '16px',
            'padding-top': '12px',
          },
          children: parts,
        },
      ],
    });
  }

  return {
    root: {
      tag: 'table',
      attrs: { cellpadding: '0', cellspacing: '0', border: '0', role: 'presentation' },
      style: { 'border-collapse': 'collapse', ...base },
      children: [{ tag: 'tbody', children: rows }],
    },
    warnings,
    photo,
  };
}

function styleText(style: Readonly<Record<string, string>>): string {
  return Object.entries(style)
    .map(([property, value]) => `${property}:${value}`)
    .join(';');
}

/** The signature as an HTML fragment with inline styles, every value escaped. */
export function toHtml(node: SigNode | string): string {
  if (typeof node === 'string') return escapeHtml(node);
  const attributes = Object.entries(node.attrs ?? {}).map(
    ([key, value]) => code` ${key}="${escapeHtml(value)}"`,
  );
  if (node.style && Object.keys(node.style).length > 0)
    attributes.push(code` style="${escapeHtml(styleText(node.style))}"`);
  const open = `<${node.tag}${attributes.join('')}>`;
  if (node.tag === 'br' || node.tag === 'img') return open;
  return `${open}${(node.children ?? []).map(toHtml).join('')}</${node.tag}>`;
}

/** A plain-text version for mail clients that send text only. */
export function toPlainText(node: SigNode | string): string {
  const out: string[] = [];
  const walk = (current: SigNode | string) => {
    if (typeof current === 'string') {
      out.push(current);
      return;
    }
    if (current.tag === 'br') {
      out.push('\n');
      return;
    }
    if (current.tag === 'tr' && out.length > 0) out.push('\n');
    if (current.tag === 'div' && out.length > 0) out.push('\n');
    const isBadge = current.tag === 'a' && current.attrs?.title !== undefined;
    if (isBadge) {
      out.push(code`${current.attrs?.title ?? ''}: ${current.attrs?.href ?? ''}  `);
      return;
    }
    (current.children ?? []).forEach(walk);
  };
  walk(node);
  return out
    .join('')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}
