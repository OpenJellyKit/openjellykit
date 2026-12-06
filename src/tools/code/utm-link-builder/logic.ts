import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Source and medium for each channel preset, following common analytics conventions. */
export const CHANNELS: Record<Exclude<Options['channel'], 'custom'>, [string, string]> = {
  'google-ads': ['google', 'cpc'],
  'microsoft-ads': ['bing', 'cpc'],
  'facebook-ads': ['facebook', 'paid_social'],
  facebook: ['facebook', 'social'],
  instagram: ['instagram', 'social'],
  linkedin: ['linkedin', 'social'],
  x: ['x', 'social'],
  newsletter: ['newsletter', 'email'],
  'qr-code': ['qr_code', 'print'],
};

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const NOT_WEB = /^(?:javascript|data|mailto|tel|sms|file|ftp|vbscript|blob|about):/i;

/** Reads the page address, adding https:// when it was left off. */
export function readPageUrl(text: string): URL {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.emptyUrl);
  if (NOT_WEB.test(trimmed)) throw new ToolError(s.notWeb);
  const withScheme = trimmed.startsWith('//')
    ? code`https:${trimmed}`
    : SCHEME.test(trimmed)
      ? trimmed
      : code`https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new ToolError(s.notAUrl(trimmed));
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ToolError(s.notWeb);
  if (url.hostname === '' || /\s/.test(trimmed)) throw new ToolError(s.notAUrl(trimmed));
  return url;
}

export function normaliseValue(value: string, options: Pick<Options, 'lowercase' | 'spaces'>) {
  let result = value.trim().replace(/\s+/g, ' ');
  if (options.spaces === 'underscore') result = result.replace(/ /g, '_');
  if (options.spaces === 'hyphen') result = result.replace(/ /g, '-');
  return options.lowercase ? result.toLowerCase() : result;
}

function keyOf(pair: string): string {
  const raw = pair.split('=')[0] ?? '';
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' ')).toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

export function buildUtmUrl(options: Options): string {
  const url = readPageUrl(options.url);
  const [presetSource, presetMedium] =
    options.channel === 'custom' ? [options.source, options.medium] : CHANNELS[options.channel];
  const values = [presetSource, presetMedium, options.campaign, options.term, options.content].map(
    (value) => normaliseValue(value, options),
  );
  const [source, medium, campaign] = values;
  if (!source) throw new ToolError(s.missing(s.sourceName));
  if (!medium) throw new ToolError(s.missing(s.mediumName));
  if (!campaign) throw new ToolError(s.missing(s.campaignName));

  // Other parameters are kept exactly as written; only the five campaign keys are replaced.
  const kept = url.search
    .slice(1)
    .split('&')
    .filter((pair) => pair !== '' && !(UTM_KEYS as readonly string[]).includes(keyOf(pair)));
  const added = UTM_KEYS.flatMap((key, index) => {
    const value = values[index];
    return value ? [code`${key}=${encodeURIComponent(value)}`] : [];
  });
  url.search = [...kept, ...added].join('&');
  return url.toString();
}
