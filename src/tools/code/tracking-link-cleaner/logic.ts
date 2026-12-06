import type { CleanerOptions } from './options';
import { s } from './strings';

/**
 * Parameters whose only job is to report where a click came from. Each one is
 * here because it is set by an ad, analytics or email platform and the page it
 * lands on works the same without it. Names are compared in lower case.
 */
const TRACKERS = new Set([
  // Google Ads and Analytics
  'gclid',
  'gclsrc',
  'dclid',
  'gbraid',
  'wbraid',
  'gad_source',
  'gad_campaignid',
  '_ga',
  '_gl',
  'srsltid',
  // Microsoft, Yandex
  'msclkid',
  'yclid',
  'ysclid',
  '_openstat',
  // Social networks
  'fbclid',
  'fb_action_ids',
  'fb_action_types',
  'fb_source',
  'fb_ref',
  'igshid',
  'igsh',
  'twclid',
  'ttclid',
  'li_fat_id',
  'epik',
  'sccid',
  'ref_src',
  'ref_url',
  // Email and marketing automation
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  '__hstc',
  '__hssc',
  '__hsfp',
  'hsctatracking',
  'mkt_tok',
  'vero_id',
  'vero_conv',
  'oly_anon_id',
  'oly_enc_id',
  'rb_clickid',
  's_cid',
  'wickedid',
  'irclickid',
  // Piwik, the older name of Matomo
  'pk_campaign',
  'pk_kwd',
  'pk_keyword',
  'pk_source',
  'pk_medium',
  'pk_content',
  'pk_cid',
]);

/** Families of campaign parameters: Google's utm_, Matomo's mtm_ and HubSpot ads' hsa_. */
const TRACKER_PREFIXES = ['utm_', 'mtm_', 'hsa_'];

export function isTracker(name: string, scope: CleanerOptions['scope']): boolean {
  const key = name.toLowerCase();
  if (scope === 'utm') return key.startsWith('utm_');
  return TRACKERS.has(key) || TRACKER_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function parameterName(segment: string): string {
  const raw = segment.split('=', 1)[0] ?? '';
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    return raw;
  }
}

export type CleanedLink = { url: string; removed: string[] };

/**
 * Removes tracking parameters from one link without re-encoding anything:
 * the parameters that stay keep their spelling, order and encoding, and the
 * fragment is untouched.
 */
export function cleanLink(link: string, scope: CleanerOptions['scope']): CleanedLink {
  const hash = link.indexOf('#');
  const beforeHash = hash < 0 ? link : link.slice(0, hash);
  const fragment = hash < 0 ? '' : link.slice(hash);
  const question = beforeHash.indexOf('?');
  if (question < 0) return { url: link, removed: [] };

  const removed: string[] = [];
  const kept = beforeHash
    .slice(question + 1)
    .split('&')
    .filter((segment) => {
      if (!segment || !isTracker(parameterName(segment), scope)) return true;
      removed.push(parameterName(segment));
      return false;
    });
  if (removed.length === 0) return { url: link, removed };
  const query = kept.filter(Boolean).join('&');
  const path = beforeHash.slice(0, question);
  return { url: query ? `${path}?${query}${fragment}` : `${path}${fragment}`, removed };
}

// Quotation marks and angle brackets end a link; a straight apostrophe may be part of one.
const LINK = /\bhttps?:\/\/[^\s<>"`“”‘’«»]+/gi;
const TRAILING = /[.,;:!?'"]/;

function count(text: string, char: string): number {
  let total = 0;
  for (const each of text) if (each === char) total++;
  return total;
}

/**
 * The link as written in running text, without the punctuation that ends a sentence around it.
 * Scans from the end one character at a time: a regex anchored at $ or a split per step would
 * take quadratic time on a link followed by a long run of brackets or dots.
 */
function trimLink(match: string): string {
  let end = match.length;
  const trimPunctuation = () => {
    while (end > 0 && TRAILING.test(match[end - 1] ?? '')) end--;
  };
  trimPunctuation();
  for (const [open, close] of [
    ['(', ')'],
    ['[', ']'],
  ] as const) {
    const head = match.slice(0, end);
    let surplus = count(head, close) - count(head, open);
    while (surplus > 0 && match[end - 1] === close) {
      end--;
      surplus--;
      trimPunctuation();
    }
  }
  return match.slice(0, end);
}

export type CleanResult = {
  output: string;
  links: number;
  changed: number;
  removed: string[];
};

/** Cleans every http(s) link in the text and leaves the rest of the text as it was. */
export function cleanText(text: string, scope: CleanerOptions['scope']): CleanResult {
  let links = 0;
  let changed = 0;
  const removed: string[] = [];
  const output = text.replace(LINK, (match) => {
    const link = trimLink(match);
    links++;
    const cleaned = cleanLink(link, scope);
    if (cleaned.removed.length === 0) return match;
    changed++;
    removed.push(...cleaned.removed);
    return cleaned.url + match.slice(link.length);
  });
  return { output, links, changed, removed };
}

const NAMES_SHOWN = 6;

export function summarize(result: CleanResult): string {
  if (result.links === 0) return s.noLinks;
  if (result.removed.length === 0) return s.nothingRemoved(result.links);
  const names = [...new Set(result.removed)];
  const listed = names.slice(0, NAMES_SHOWN).join(', ');
  return s.removed(
    result.removed.length,
    result.changed,
    result.links,
    names.length > NAMES_SHOWN ? s.andMore(listed, names.length - NAMES_SHOWN) : listed,
  );
}
