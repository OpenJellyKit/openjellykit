import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/robots-txt-generator', {
  rulesTitle: 'Rules',
  groupTitle: (number: number) => `Group ${number}`,
  agents: 'User agents',
  agentsHelp:
    'Crawler names separated by commas. * means every crawler without a group of its own.',
  allow: 'Allow',
  disallow: 'Disallow',
  pathsHelp:
    'One path per line, starting with /. * matches anything; $ at the end means the path ends there.',
  addGroup: 'Add a group',
  removeGroup: (number: number) => `Remove group ${number}`,
  sitemaps: 'Sitemaps',
  sitemapsHelp: 'Full addresses, one per line.',
  allowAll: 'Allow everything',
  blockAll: 'Block everything',
  sample: 'Load sample',
  resultTitle: 'robots.txt',
  testerTitle: 'Test an address',
  testUrl: 'Address or path',
  testAgent: 'Crawler',
  allowed: 'Allowed',
  blocked: 'Blocked',
  allowedBy: (path: string, who: string) => `Allowed by "Allow: ${path}" in the rules for ${who}.`,
  blockedBy: (path: string, who: string) =>
    `Blocked by "Disallow: ${path}" in the rules for ${who}.`,
  everyCrawler: 'every crawler (*)',
  noGroup: 'Allowed: no group applies to this crawler, so everything is allowed.',
  noMatch: (who: string) => `Allowed: no rule for ${who} matches this path.`,
  robotsItself: 'Allowed: crawlers may always read /robots.txt itself.',
  testNeedsRules: 'Fix the rules above to test an address.',

  noAgent: (group: number) =>
    `Group ${group} has no user agent. Enter a crawler name, or * for every crawler.`,
  badAgent: (group: number, agent: string) =>
    `Group ${group}: "${agent}" is not a crawler name. Use letters, digits, dots, hyphens and underscores, or *.`,
  badPath: (group: number, path: string) =>
    `Group ${group}: "${path}" is not a path. Start it with / (or *), and leave out spaces and #.`,
  badSitemap: (text: string) =>
    `"${text}" is not a full sitemap address. Sitemap lines need the whole address, starting with https://.`,
  tooManyGroups: (max: number) => `A file can have up to ${max} groups here.`,
  tooManyLines: (max: number) =>
    `The rules run past ${max} lines. Combine paths with * where you can.`,
  noTestUrl: 'Enter an address or a path to test.',
  badTestUrl: (text: string) => `"${text}" is not a full address or a path starting with /.`,
  noTestAgent: 'Enter the name of the crawler to test as.',

  sampleDisallowAdmin: '/admin/',
  sampleAllowAdmin: '/admin/help/',
  sampleDisallowCart: '/cart',
  sampleDisallowSearch: '/*?q=',
  sampleSitemap: 'https://example.com/sitemap.xml',
  sampleTestUrl: 'https://example.com/admin/settings',
  sampleTestAgent: 'Googlebot',
});
