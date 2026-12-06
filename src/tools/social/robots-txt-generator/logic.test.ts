import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildRobots,
  describeVerdict,
  pathMatches,
  pathOf,
  readGroups,
  testUrl,
  type GroupDraft,
} from './logic';
import { s } from './strings';

const g = (agents: string, allow = '', disallow = ''): GroupDraft => ({ agents, allow, disallow });

describe('buildRobots', () => {
  it('writes groups and sitemaps exactly', () => {
    expect(
      buildRobots(
        [g('*', '/admin/help/', '/admin/\n\n /cart \n'), g('BadBot, OtherBot', '', '/')],
        'https://example.com/sitemap.xml\nhttps://example.com/news.xml',
      ),
    ).toBe(
      [
        'User-agent: *',
        'Allow: /admin/help/',
        'Disallow: /admin/',
        'Disallow: /cart',
        '',
        'User-agent: BadBot',
        'User-agent: OtherBot',
        'Disallow: /',
        '',
        'Sitemap: https://example.com/sitemap.xml',
        'Sitemap: https://example.com/news.xml',
        '',
      ].join('\n'),
    );
  });

  it('gives a group with no rules an empty Disallow, which allows everything', () => {
    expect(buildRobots([g('*')], '')).toBe('User-agent: *\nDisallow:\n');
  });

  it('refuses what a crawler would misread', () => {
    expect(() => buildRobots([g('')], '')).toThrow(new ToolError(s.noAgent(1)));
    expect(() => buildRobots([g('*'), g('Bad Bot')], '')).toThrow(s.badAgent(2, 'Bad Bot'));
    expect(() => buildRobots([g('*', '', 'admin')], '')).toThrow(s.badPath(1, 'admin'));
    expect(() => buildRobots([g('*', '', '/a#b')], '')).toThrow(s.badPath(1, '/a#b'));
    expect(() => buildRobots([g('*')], '/sitemap.xml')).toThrow(s.badSitemap('/sitemap.xml'));
    expect(() =>
      buildRobots(
        Array.from({ length: 51 }, () => g('*')),
        '',
      ),
    ).toThrow(s.tooManyGroups(50));
    const many = Array.from({ length: 2001 }, (_, i) => `/p${i}`).join('\n');
    expect(() => buildRobots([g('*', '', many)], '')).toThrow(s.tooManyLines(2000));
  });

  it('keeps Unicode paths as written', () => {
    expect(buildRobots([g('*', '', '/café/')], '')).toContain('Disallow: /café/');
  });
});

describe('pathMatches (RFC 9309 examples)', () => {
  it('matches prefixes, wildcards and end anchors', () => {
    expect(pathMatches('/fish', '/fish.html')).toBe(true);
    expect(pathMatches('/fish', '/Fish.asp')).toBe(false);
    expect(pathMatches('/fish*', '/fishheads/yummy.html')).toBe(true);
    expect(pathMatches('/fish/', '/fish')).toBe(false);
    expect(pathMatches('/*.php', '/folder/filename.php?parameters')).toBe(true);
    expect(pathMatches('/*.php$', '/filename.php')).toBe(true);
    expect(pathMatches('/*.php$', '/filename.php?parameters')).toBe(false);
    expect(pathMatches('/fish*.php', '/fishheads/catfish.php?parameters')).toBe(true);
    expect(pathMatches('/fish*.php', '/Fish.PHP')).toBe(false);
    expect(pathMatches('/', '/anything')).toBe(true);
    expect(pathMatches('/$', '/')).toBe(true);
    expect(pathMatches('/$', '/a')).toBe(false);
  });

  it('compares non-ASCII paths in their encoded form', () => {
    expect(pathMatches('/café/', '/caf%C3%A9/menu')).toBe(true);
  });

  it('stays fast on a pattern built to backtrack', () => {
    const start = performance.now();
    expect(pathMatches(`/${'*a'.repeat(200)}b$`, `/${'a'.repeat(2000)}`)).toBe(false);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('testUrl', () => {
  const groups = readGroups([
    g('*', '/p', '/'),
    g('googlebot', '/folder/page', '/folder/'),
    g('Googlebot', '', '/private'),
    g('bingbot', '/page', '/*.htm'),
  ]);

  it('picks the most specific rule, and Allow on a tie', () => {
    expect(testUrl(groups, 'Bingbot', '/page.htm')).toMatchObject({
      allowed: false,
      rule: { allow: false, path: '/*.htm' },
    });
    const tie = readGroups([g('*', '/page', '/page')]);
    expect(testUrl(tie, 'x', '/page').allowed).toBe(true);
    expect(testUrl(groups, 'Other', '/p')).toMatchObject({ allowed: true, agent: '*' });
    expect(testUrl(groups, 'Other', '/q').allowed).toBe(false);
  });

  it('combines every group naming the crawler, ignoring case, and skips *', () => {
    expect(testUrl(groups, 'GOOGLEBOT', '/folder/page')).toMatchObject({
      allowed: true,
      agent: 'GOOGLEBOT',
    });
    expect(testUrl(groups, 'googlebot', '/private/x').allowed).toBe(false);
    expect(testUrl(groups, 'googlebot', '/elsewhere')).toMatchObject({
      allowed: true,
      rule: null,
    });
  });

  it('allows everything when no group applies, and always allows /robots.txt', () => {
    const only = readGroups([g('BadBot', '', '/')]);
    expect(testUrl(only, 'Googlebot', '/x')).toMatchObject({ allowed: true, agent: null });
    expect(testUrl(only, 'BadBot', 'https://example.com/robots.txt')).toMatchObject({
      allowed: true,
      robotsFile: true,
    });
  });

  it('describes each verdict in words', () => {
    expect(describeVerdict(testUrl(groups, 'Other', '/q'))).toBe(s.blockedBy('/', s.everyCrawler));
    expect(describeVerdict(testUrl(groups, 'googlebot', '/folder/page'))).toBe(
      s.allowedBy('/folder/page', 'googlebot'),
    );
    expect(describeVerdict(testUrl(groups, 'googlebot', '/x'))).toBe(s.noMatch('googlebot'));
    expect(describeVerdict(testUrl(readGroups([g('A')]), 'B', '/'))).toBe(s.noGroup);
    expect(describeVerdict(testUrl(groups, 'x', '/robots.txt'))).toBe(s.robotsItself);
  });

  it('reads full addresses and paths, and refuses anything else', () => {
    expect(pathOf('https://example.com/a/b?c=1#frag')).toBe('/a/b?c=1');
    expect(pathOf('/café')).toBe('/caf%C3%A9');
    expect(() => pathOf('')).toThrow(s.noTestUrl);
    expect(() => pathOf('example.com/a')).toThrow(s.badTestUrl('example.com/a'));
    expect(() => pathOf('ftp://example.com/')).toThrow(ToolError);
    expect(() => testUrl(groups, ' ', '/')).toThrow(s.noTestAgent);
  });

  it('treats __proto__ as an ordinary crawler name', () => {
    const odd = readGroups([g('__proto__', '', '/')]);
    expect(testUrl(odd, '__proto__', '/x').allowed).toBe(false);
  });
});
