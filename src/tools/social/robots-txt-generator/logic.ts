import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** One group as the form holds it: text the person typed. */
export type GroupDraft = {
  /** User agents, separated by commas or line breaks. */
  agents: string;
  /** Paths, one per line. */
  allow: string;
  disallow: string;
};

export type Rule = { allow: boolean; path: string };
export type Group = { agents: string[]; rules: Rule[] };

/** Most groups, paths and sitemaps one file is given. Far past what any real site uses. */
export const MAX_GROUPS = 50;
export const MAX_LINES = 2000;

const AGENT = /^(?:\*|[A-Za-z0-9_.-]+)$/;

function splitList(text: string, separator: RegExp): string[] {
  return text
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** A rule path: starts with / or *, no spaces, no # (which would start a comment). */
export function checkPath(path: string, group: number): string {
  if (!/^[/*]/.test(path) || /[\s#]/.test(path)) throw new ToolError(s.badPath(group, path));
  return path;
}

export function checkSitemap(text: string): string {
  let url: URL;
  try {
    if (/\s/.test(text)) throw new TypeError();
    url = new URL(text);
  } catch {
    throw new ToolError(s.badSitemap(text));
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new ToolError(s.badSitemap(text));
  return text;
}

/** Turns the form into checked groups. */
export function readGroups(drafts: GroupDraft[]): Group[] {
  if (drafts.length > MAX_GROUPS) throw new ToolError(s.tooManyGroups(MAX_GROUPS));
  let total = 0;
  return drafts.map((draft, index) => {
    const number = index + 1;
    const agents = splitList(draft.agents, /[,\n\r]+/);
    if (agents.length === 0) throw new ToolError(s.noAgent(number));
    for (const agent of agents) {
      if (!AGENT.test(agent)) throw new ToolError(s.badAgent(number, agent));
    }
    const allow = splitList(draft.allow, /\r\n|\r|\n/).map((path) => checkPath(path, number));
    const disallow = splitList(draft.disallow, /\r\n|\r|\n/).map((path) => checkPath(path, number));
    total += agents.length + allow.length + disallow.length;
    if (total > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
    return {
      agents,
      rules: [
        ...allow.map((path) => ({ allow: true, path })),
        ...disallow.map((path) => ({ allow: false, path })),
      ],
    };
  });
}

/** The robots.txt text. A group with no rules gets an empty Disallow, which allows everything. */
export function renderRobots(groups: Group[], sitemaps: string[]): string {
  const blocks = groups.map((group) => {
    const lines = group.agents.map((agent) => code`User-agent: ${agent}`);
    if (group.rules.length === 0) lines.push(code`Disallow:`);
    for (const rule of group.rules) {
      lines.push(rule.allow ? code`Allow: ${rule.path}` : code`Disallow: ${rule.path}`);
    }
    return lines.join('\n');
  });
  if (sitemaps.length > 0) blocks.push(sitemaps.map((url) => code`Sitemap: ${url}`).join('\n'));
  return blocks.join('\n\n') + '\n';
}

export function buildRobots(drafts: GroupDraft[], sitemapText: string): string {
  const groups = readGroups(drafts);
  const sitemaps = splitList(sitemapText, /\r\n|\r|\n/).map(checkSitemap);
  return renderRobots(groups, sitemaps);
}

/** Percent-encodes characters outside ASCII, as a crawler does before it compares. */
function encodeNonAscii(text: string): string {
  return text.replace(/[^\x00-\x7F]+/g, (run) => {
    try {
      return encodeURI(run);
    } catch {
      // A lone surrogate cannot be encoded; it is compared as it is.
      return run;
    }
  });
}

/**
 * Whether a rule path matches the start of a URL path, with * for any run of
 * characters and a final $ for "ends here" (RFC 9309, section 2.2.3). Works
 * without regular expressions, so no pattern can make it slow.
 */
export function pathMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const p = encodeNonAscii(anchored ? pattern.slice(0, -1) : `${pattern}*`);
  const text = path;
  let i = 0;
  let j = 0;
  let star = -1;
  let mark = 0;
  while (i < text.length) {
    if (j < p.length && p[j] !== '*' && p[j] === text[i]) {
      i += 1;
      j += 1;
    } else if (j < p.length && p[j] === '*') {
      star = j;
      mark = i;
      j += 1;
    } else if (star !== -1) {
      j = star + 1;
      mark += 1;
      i = mark;
    } else {
      return false;
    }
  }
  while (j < p.length && p[j] === '*') j += 1;
  return j === p.length;
}

/** The path and query of what was typed: a full address or a path starting with /. */
export function pathOf(raw: string): string {
  const text = raw.trim();
  if (!text) throw new ToolError(s.noTestUrl);
  let url: URL;
  try {
    url = text.startsWith('/') ? new URL(text, code`https://host.invalid`) : new URL(text);
  } catch {
    throw new ToolError(s.badTestUrl(text));
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ToolError(s.badTestUrl(text));
  }
  return url.pathname + url.search;
}

export type Verdict = {
  allowed: boolean;
  /** The rule that decided, or null when none matched. */
  rule: Rule | null;
  /** The user-agent line of the groups that applied; null when no group applied. */
  agent: string | null;
  /** The address was /robots.txt, which is always allowed. */
  robotsFile: boolean;
};

/**
 * RFC 9309: the groups naming the crawler (case-insensitively) apply, combined;
 * failing those, the * groups. Among their rules the longest matching path
 * wins, and Allow wins a tie. /robots.txt itself is always allowed.
 */
export function testUrl(groups: Group[], userAgent: string, url: string): Verdict {
  const agent = userAgent.trim();
  if (!agent) throw new ToolError(s.noTestAgent);
  const path = pathOf(url);
  const wanted = agent.toLowerCase();
  let applying = groups.filter((group) =>
    group.agents.some((name) => name !== '*' && name.toLowerCase() === wanted),
  );
  let matchedAgent: string | null = applying.length > 0 ? agent : null;
  if (applying.length === 0) {
    applying = groups.filter((group) => group.agents.includes('*'));
    matchedAgent = applying.length > 0 ? '*' : null;
  }
  if (path === '/robots.txt') {
    return { allowed: true, rule: null, agent: matchedAgent, robotsFile: true };
  }
  let best: Rule | null = null;
  let bestLength = -1;
  for (const group of applying) {
    for (const rule of group.rules) {
      if (!pathMatches(rule.path, path)) continue;
      const length = encodeNonAscii(rule.path).length;
      if (length > bestLength || (length === bestLength && rule.allow && !best?.allow)) {
        best = rule;
        bestLength = length;
      }
    }
  }
  return { allowed: best ? best.allow : true, rule: best, agent: matchedAgent, robotsFile: false };
}

/** The verdict as a sentence. */
export function describeVerdict(verdict: Verdict): string {
  if (verdict.robotsFile) return s.robotsItself;
  if (verdict.agent === null) return s.noGroup;
  const who = verdict.agent === '*' ? s.everyCrawler : verdict.agent;
  if (!verdict.rule) return s.noMatch(who);
  return verdict.rule.allow
    ? s.allowedBy(verdict.rule.path, who)
    : s.blockedBy(verdict.rule.path, who);
}
