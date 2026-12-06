import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

type LicenseId = Exclude<Options['license'], 'none'>;

/** SPDX identifier and display name of each license. */
const LICENSES: Readonly<Record<LicenseId, { spdx: string; name: () => string }>> = {
  mit: { spdx: code`MIT`, name: () => s.mit },
  apache: { spdx: code`Apache-2.0`, name: () => s.apache },
  gpl3: { spdx: code`GPL-3.0`, name: () => s.gpl3 },
  lgpl3: { spdx: code`LGPL-3.0`, name: () => s.lgpl3 },
  agpl3: { spdx: code`AGPL-3.0`, name: () => s.agpl3 },
  bsd2: { spdx: code`BSD-2-Clause`, name: () => s.bsd2 },
  bsd3: { spdx: code`BSD-3-Clause`, name: () => s.bsd3 },
  mpl2: { spdx: code`MPL-2.0`, name: () => s.mpl2 },
  isc: { spdx: code`ISC`, name: () => s.isc },
  unlicense: { spdx: code`Unlicense`, name: () => s.unlicense },
};

export function spdxId(license: Options['license']): string {
  return license === 'none' ? '' : LICENSES[license].spdx;
}

/** A fence longer than any run of backticks in the code, so the block cannot be closed early. */
export function codeBlock(text: string, language: string): string {
  let longest = 0;
  for (const run of text.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text.trimEnd()}\n${fence}`;
}

/** The anchor GitHub gives a heading: lower case, punctuation dropped, spaces to hyphens. */
export function headingAnchor(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/** shields.io static badges use - and _ as separators, so literal ones are doubled. */
export function shieldsText(text: string): string {
  return encodeURIComponent(text.replace(/-/g, '--').replace(/_/g, '__'));
}

/** An npm package name in a URL path: a scope's @ and / stay readable. */
export function npmPath(name: string): string {
  return name
    .split('/')
    .map((part) => encodeURIComponent(part).replace(/^%40/, '@'))
    .join('/');
}

export type Badge = { alt: string; image: string; link: string };

export type SectionBody =
  | { kind: 'list'; items: string[] }
  /** A table of contents: each heading with the anchor GitHub gives it. */
  | { kind: 'links'; items: { text: string; anchor: string }[] }
  | { kind: 'code'; code: string; language: string }
  | { kind: 'text'; text: string };

/** The README as a list of parts, which both the Markdown file and the preview are built from. */
export type Block =
  | { kind: 'title'; text: string }
  | { kind: 'badges'; badges: Badge[] }
  | { kind: 'text'; text: string }
  | { kind: 'section'; heading: string; body: SectionBody };

function badges(options: Options): Badge[] {
  const name = options.name.trim();
  const out: Badge[] = [];
  if (options.license !== 'none' && options.licenseBadge) {
    const spdx = LICENSES[options.license].spdx;
    out.push({
      alt: s.licenseBadgeAlt(spdx),
      image: code`https://img.shields.io/badge/license-${shieldsText(spdx)}-blue.svg`,
      link: code`LICENSE`,
    });
  }
  if (options.npmBadge && name) {
    const path = npmPath(name);
    out.push({
      alt: s.npmBadgeAlt,
      image: code`https://img.shields.io/npm/v/${path}.svg`,
      link: code`https://www.npmjs.com/package/${path}`,
    });
  }
  return out;
}

function lines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim().replace(/^[-*+]\s+/, ''))
    .filter((line) => line !== '');
}

export function readmeBlocks(options: Options): Block[] {
  const blocks: Block[] = [{ kind: 'title', text: options.name.trim() || s.untitled }];
  const badgeList = badges(options);
  if (badgeList.length > 0) blocks.push({ kind: 'badges', badges: badgeList });
  const description = options.description.trim();
  if (description) blocks.push({ kind: 'text', text: description });

  const sections: { heading: string; body: SectionBody }[] = [];
  const features = lines(options.features);
  if (features.length > 0) {
    sections.push({ heading: s.headingFeatures, body: { kind: 'list', items: features } });
  }
  if (options.install.trim()) {
    sections.push({
      heading: s.headingInstall,
      body: { kind: 'code', code: options.install.trim(), language: 'bash' },
    });
  }
  if (options.usage.trim()) {
    const language = options.usageLanguage === 'text' ? '' : options.usageLanguage;
    sections.push({
      heading: s.headingUsage,
      body: { kind: 'code', code: options.usage.trimEnd(), language },
    });
  }
  if (options.contributing) {
    sections.push({
      heading: s.headingContributing,
      body: { kind: 'text', text: s.contributingText },
    });
  }
  if (options.license !== 'none') {
    const name = LICENSES[options.license].name();
    const author = options.author.trim();
    sections.push({
      heading: s.headingLicense,
      body: { kind: 'text', text: author ? s.licenseLineBy(name, author) : s.licenseLine(name) },
    });
  }

  if (options.toc && sections.length > 1) {
    const items = sections.map((section) => ({
      text: section.heading,
      anchor: headingAnchor(section.heading),
    }));
    blocks.push({ kind: 'section', heading: s.headingContents, body: { kind: 'links', items } });
  }
  for (const section of sections) blocks.push({ kind: 'section', ...section });
  return blocks;
}

function bodyMarkdown(body: SectionBody): string {
  switch (body.kind) {
    case 'list':
      return body.items.map((item) => `- ${item}`).join('\n');
    case 'links':
      return body.items.map((item) => `- [${item.text}](#${item.anchor})`).join('\n');
    case 'code':
      return codeBlock(body.code, body.language);
    case 'text':
      return body.text;
  }
}

/** The README as Markdown. */
export function buildReadme(options: Options): string {
  const parts = readmeBlocks(options).map((block) => {
    switch (block.kind) {
      case 'title':
        return `# ${block.text}`;
      case 'badges':
        return block.badges
          .map((badge) => code`[![${badge.alt}](${badge.image})](${badge.link})`)
          .join(' ');
      case 'text':
        return block.text;
      case 'section':
        return `## ${block.heading}\n\n${bodyMarkdown(block.body)}`;
    }
  });
  return parts.join('\n\n') + '\n';
}

/** Markdown links in the tool's own sentences, as their text, for the preview. */
export function linkText(text: string): string {
  return text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}
