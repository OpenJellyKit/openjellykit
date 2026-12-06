import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { MAX_REDIRECTS, generateRules, parseRedirects, type Options } from './logic';
import { s } from './strings';

const apache: Options = { target: 'apache', status: '301', trailingSlash: true };
const nginx: Options = { ...apache, target: 'nginx' };
const netlify: Options = { ...apache, target: 'netlify' };
const vercel: Options = { ...apache, target: 'vercel' };

function failure(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('parseRedirects', () => {
  it('splits on spaces, tabs, commas and arrows, skipping blanks and comments', () => {
    const list = parseRedirects(
      '# heading\n\n/a /b\n/c\t/d\n/e,/f\n/g -> /h\n/i => https://example.org/i\n/j→/k',
    );
    expect(list.map((r) => [r.line, r.path, r.to])).toEqual([
      [3, '/a', '/b'],
      [4, '/c', '/d'],
      [5, '/e', '/f'],
      [6, '/g', '/h'],
      [7, '/i', 'https://example.org/i'],
      [8, '/j', '/k'],
    ]);
  });

  it('reduces a full old URL to its path and query, and drops a fragment', () => {
    const [r] = parseRedirects('https://old.example.com/shop/item.php?id=7#top /item/7');
    expect(r).toMatchObject({ path: '/shop/item.php', query: 'id=7', to: '/item/7' });
  });

  it('keeps Unicode decoded for matching and encoded for the wire', () => {
    const [a, b] = parseRedirects('/café /cafe\n/caf%C3%A9-2 /ünï');
    expect(a).toMatchObject({ path: '/café', encodedPath: '/caf%C3%A9' });
    expect(b).toMatchObject({ path: '/café-2', encodedPath: '/caf%C3%A9-2', to: '/%C3%BCn%C3%AF' });
  });

  it('reports each mistake with its line number', () => {
    expect(failure(() => parseRedirects('/a /b\n/only')).message).toBe(s.missingTarget(2));
    expect(failure(() => parseRedirects('/a /b /c')).message).toBe(s.tooManyParts(1));
    expect(failure(() => parseRedirects('old /b')).message).toBe(s.notAPath(1, 'old'));
    expect(failure(() => parseRedirects('//evil.example /b')).message).toBe(
      s.notAPath(1, '//evil.example'),
    );
    expect(failure(() => parseRedirects('/a new')).message).toBe(s.badTarget(1, 'new'));
    expect(failure(() => parseRedirects('/a javascript:alert(1)')).message).toBe(
      s.badTarget(1, 'javascript:alert(1)'),
    );
    expect(failure(() => parseRedirects('/a /a')).message).toBe(s.sameAsSource(1));
    expect(failure(() => parseRedirects('/a /b\n\n/a /c')).message).toBe(s.duplicate(3, '/a', 1));
  });

  it('caps the number of redirects', () => {
    const many = Array.from({ length: MAX_REDIRECTS + 1 }, (_, i) => `/o${i} /n${i}`).join('\n');
    expect(failure(() => parseRedirects(many)).message).toBe(s.tooMany(MAX_REDIRECTS));
    const atCap = Array.from({ length: MAX_REDIRECTS }, (_, i) => `/o${i} /n${i}`).join('\n');
    expect(generateRules(atCap, nginx).count).toBe(MAX_REDIRECTS);
  });

  it('gives nothing for empty or comment-only input', () => {
    expect(generateRules('', apache)).toEqual({ output: '', count: 0, skipped: 0 });
    expect(generateRules('  \n# only a note\n', vercel).output).toBe('');
  });
});

describe('Apache', () => {
  it('writes exact, escaped mod_rewrite rules', () => {
    expect(generateRules('/about-us /about\n/a.b+c(1) /x', apache).output).toBe(
      [
        'RewriteEngine On',
        '',
        'RewriteRule ^about-us/?$ /about [R=301,L,NE]',
        '',
        'RewriteRule ^a\\.b\\+c\\(1\\)/?$ /x [R=301,L,NE]',
        '',
      ].join('\n'),
    );
  });

  it('matches an old query string and drops it, unless the target has its own', () => {
    expect(generateRules('/p.php?id=42 /products/42', apache).output).toContain(
      'RewriteCond %{QUERY_STRING} ^id=42$\nRewriteRule ^p\\.php/?$ /products/42 [R=301,L,NE,QSD]',
    );
    expect(generateRules('/p.php?id=42 /products?ref=old', apache).output).toContain(
      '[R=301,L,NE]',
    );
  });

  it('honours status and the trailing-slash option, and quotes and escapes what it must', () => {
    const out = generateRules('/old%20page /new%20page\n/x /50%25-off', {
      ...apache,
      status: '302',
      trailingSlash: false,
    }).output;
    expect(out).toContain('RewriteRule "^old page$" /new\\%20page [R=302,L,NE]');
    expect(out).toContain('RewriteRule ^x$ /50\\%25-off [R=302,L,NE]');
    expect(generateRules('/dir/ /d', apache).output).toContain('RewriteRule ^dir/$ /d');
  });
});

describe('Nginx', () => {
  it('writes exact locations that pass the query string on', () => {
    expect(generateRules('/about-us /about', nginx).output).toBe(
      [
        s.nginxHeader,
        '',
        'location = /about-us {',
        '    return 301 /about$is_args$args;',
        '}',
        'location = /about-us/ {',
        '    return 301 /about$is_args$args;',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('tests $request_uri for an old query string', () => {
    expect(generateRules('/p.php?id=42 https://example.com/p/42', nginx).output).toContain(
      'if ($request_uri = "/p.php?id=42") {\n    return 301 https://example.com/p/42;\n}',
    );
  });

  it('quotes paths with spaces, keeps the target’s own query and defuses $', () => {
    const out = generateRules('/my%20page /new?x=1\n/a /b$c', {
      ...nginx,
      trailingSlash: false,
    }).output;
    expect(out).toContain('location = "/my page" {\n    return 301 /new?x=1;\n}');
    expect(out).toContain('return 301 /b%24c$is_args$args;');
    expect(out).not.toContain('location = "/my page/"');
  });
});

describe('Netlify', () => {
  it('aligns one line per redirect, encoded', () => {
    expect(generateRules('/a /b\n/café /cafe', { ...netlify, status: '308' }).output).toBe(
      '/a          /b  308\n/caf%C3%A9  /cafe  308\n',
    );
  });

  it('lists query-string redirects as comments and counts them', () => {
    const result = generateRules('/p?id=1 /q\n/r /s', netlify);
    expect(result.output).toBe(`${s.netlifySkipped('/p?id=1')}\n/r  /s  301\n`);
    expect(result).toMatchObject({ count: 1, skipped: 1 });
  });

  it('keeps placeholders from being read into a literal path', () => {
    expect(generateRules('/:id/* /x', netlify).output).toBe('/%3Aid/%2A  /x  301\n');
  });
});

describe('Vercel', () => {
  it('writes vercel.json redirects with the right status fields', () => {
    const json = (options: Options, text = '/a /b') =>
      JSON.parse(generateRules(text, options).output) as { redirects: unknown[] };
    expect(json(vercel).redirects).toEqual([{ source: '/a', destination: '/b', statusCode: 301 }]);
    expect(json({ ...vercel, status: '308' }).redirects).toEqual([
      { source: '/a', destination: '/b', permanent: true },
    ]);
    expect(json({ ...vercel, status: '307' }).redirects).toEqual([
      { source: '/a', destination: '/b', permanent: false },
    ]);
  });

  it('escapes pattern characters and matches query values with has', () => {
    const { redirects } = JSON.parse(
      generateRules('/a(1):b?q=1.5&__proto__=x /c', vercel).output,
    ) as { redirects: { source: string; has: unknown[] }[] };
    expect(redirects[0]?.source).toBe('/a\\(1\\)\\:b');
    expect(redirects[0]?.has).toEqual([
      { type: 'query', key: 'q', value: '1\\.5' },
      { type: 'query', key: '__proto__', value: 'x' },
    ]);
  });
});
