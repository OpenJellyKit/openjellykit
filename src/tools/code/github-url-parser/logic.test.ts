import { describe, expect, it } from 'vitest';
import type { Readout } from '@/lib/readout';
import { githubLinks, inspect, parseGithubUrl } from './logic';

const links = (text: string) =>
  Object.fromEntries(githubLinks(parseGithubUrl(text)).map((link) => [link.label, link.url]));
function rows(readout: Readout, title: string): Record<string, string> {
  const section = readout.sections.find((item) => item.kind === 'rows' && item.title === title);
  if (section?.kind !== 'rows') return {};
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
}

describe('parseGithubUrl', () => {
  it('reads the repository forms', () => {
    const expected = { owner: 'octocat', repo: 'Hello-World', kind: 'repository', ref: null };
    for (const text of [
      'https://github.com/octocat/Hello-World',
      'https://github.com/octocat/Hello-World/',
      'http://www.github.com/octocat/Hello-World',
      'github.com/octocat/Hello-World',
      'https://github.com/octocat/Hello-World.git',
      'git@github.com:octocat/Hello-World.git',
      'git@github.com:octocat/Hello-World',
      'ssh://git@github.com/octocat/Hello-World.git',
      'git+https://github.com/octocat/Hello-World.git',
      'git://github.com/octocat/Hello-World.git',
      '  https://github.com/octocat/Hello-World?tab=readme-ov-file  ',
    ]) {
      expect(parseGithubUrl(text)).toMatchObject(expected);
    }
  });

  it('reads files, folders and line ranges', () => {
    expect(
      parseGithubUrl('https://github.com/octocat/Hello-World/blob/master/docs/a%20b.md#L10-L20'),
    ).toMatchObject({
      kind: 'file',
      ref: 'master',
      path: ['docs', 'a%20b.md'],
      lines: { start: 10, end: 20 },
    });
    expect(parseGithubUrl('https://github.com/o/r/blob/main/x.ts#L7').lines).toEqual({
      start: 7,
      end: 7,
    });
    expect(parseGithubUrl('https://github.com/o/r/tree/v2.0/src/lib')).toMatchObject({
      kind: 'directory',
      ref: 'v2.0',
      path: ['src', 'lib'],
      lines: null,
    });
    expect(parseGithubUrl('https://github.com/o/r/tree/develop')).toMatchObject({
      kind: 'ref',
      ref: 'develop',
    });
  });

  it('reads raw addresses, including the refs/heads form', () => {
    expect(parseGithubUrl('https://raw.githubusercontent.com/o/r/main/src/index.ts')).toMatchObject(
      { kind: 'file', ref: 'main', path: ['src', 'index.ts'] },
    );
    expect(
      parseGithubUrl('https://raw.githubusercontent.com/o/r/refs/heads/main/README.md'),
    ).toMatchObject({ kind: 'file', ref: 'main', path: ['README.md'] });
  });

  it('reads commits, releases, archives, pulls and issues', () => {
    expect(parseGithubUrl('https://github.com/o/r/commit/7fd1a60b01f91b3')).toMatchObject({
      kind: 'commit',
      ref: '7fd1a60b01f91b3',
    });
    expect(parseGithubUrl('https://github.com/o/r/releases/tag/v1.2.3')).toMatchObject({
      kind: 'tag',
      ref: 'v1.2.3',
    });
    expect(
      parseGithubUrl('https://github.com/o/r/releases/download/v1.2.3/tool-linux.tar.gz'),
    ).toMatchObject({ kind: 'asset', ref: 'v1.2.3', path: ['tool-linux.tar.gz'] });
    expect(parseGithubUrl('https://github.com/o/r/archive/refs/tags/v3.zip')).toMatchObject({
      kind: 'ref',
      ref: 'v3',
    });
    expect(parseGithubUrl('https://github.com/o/r/archive/main.tar.gz').ref).toBe('main');
    expect(parseGithubUrl('https://github.com/o/r/pull/42/files')).toMatchObject({
      kind: 'pull',
      number: 42,
    });
    expect(parseGithubUrl('https://github.com/o/r/issues/7')).toMatchObject({
      kind: 'issue',
      number: 7,
    });
    expect(parseGithubUrl('https://github.com/o/r/issues')).toMatchObject({
      kind: 'section',
      section: 'issues',
    });
    expect(parseGithubUrl('https://github.com/o/r/actions/runs/1')).toMatchObject({
      kind: 'section',
      section: 'actions',
    });
  });

  it('explains what it cannot read', () => {
    expect(() => parseGithubUrl('')).toThrow('Paste a GitHub address.');
    expect(() => parseGithubUrl('https://github.com/a/b https://github.com/c/d')).toThrow(
      'Paste one address at a time.',
    );
    expect(() => parseGithubUrl(`https://github.com/o/${'r'.repeat(5000)}`)).toThrow(
      'far longer than any GitHub address',
    );
    expect(() => parseGithubUrl('https://gitlab.com/o/r')).toThrow('gitlab.com is not GitHub.');
    expect(() => parseGithubUrl('https://gist.github.com/o/abc')).toThrow('Gists are not');
    expect(() => parseGithubUrl('ftp://github.com/o/r')).toThrow('ftp addresses are not');
    expect(() => parseGithubUrl('javascript:alert(1)')).toThrow(
      '“javascript:alert(1)” is not a web address.',
    );
    expect(() => parseGithubUrl('https://github.com/')).toThrow('not a repository');
    expect(() => parseGithubUrl('https://github.com/settings/profile')).toThrow('not a repository');
    expect(() => parseGithubUrl('https://github.com/octocat')).toThrow(
      'names the account octocat but no repository',
    );
    expect(() => parseGithubUrl('https://github.com/-bad/r')).toThrow(
      '“-bad” cannot be a GitHub account name.',
    );
    expect(() => parseGithubUrl('https://github.com/o/r%20x')).toThrow(badRepo('r x'));
    expect(() => parseGithubUrl('https://github.com/%F0%9F%98%80/r')).toThrow(
      '“😀” cannot be a GitHub account name.',
    );
    expect(() => parseGithubUrl('https://raw.githubusercontent.com/o/r/main')).toThrow(
      'needs a branch and a file path',
    );
    expect(() => parseGithubUrl('git@github.com:o/r/extra')).toThrow('not a repository');
  });
});

function badRepo(repo: string) {
  return `“${repo}” cannot be a GitHub repository name.`;
}

describe('githubLinks', () => {
  it('derives raw, clone and archive links for a file', () => {
    expect(links('https://github.com/octocat/Hello-World/blob/master/README#L1-L3')).toEqual({
      'Repository page': 'https://github.com/octocat/Hello-World',
      'This item on GitHub': 'https://github.com/octocat/Hello-World/blob/master/README#L1-L3',
      'Raw file': 'https://raw.githubusercontent.com/octocat/Hello-World/master/README',
      'Clone over HTTPS': 'https://github.com/octocat/Hello-World.git',
      'Clone over SSH': 'git@github.com:octocat/Hello-World.git',
      'Clone with GitHub CLI': 'gh repo clone octocat/Hello-World',
      'Download ZIP': 'https://github.com/octocat/Hello-World/archive/master.zip',
      'Download tar.gz': 'https://github.com/octocat/Hello-World/archive/master.tar.gz',
    });
  });

  it('turns a raw address back into a page link', () => {
    expect(links('https://raw.githubusercontent.com/o/r/main/a/b.txt')['This item on GitHub']).toBe(
      'https://github.com/o/r/blob/main/a/b.txt',
    );
  });

  it('uses HEAD when no branch is named, and the commit when one is', () => {
    expect(links('git@github.com:o/r.git')['Download ZIP']).toBe(
      'https://github.com/o/r/archive/HEAD.zip',
    );
    const commit = links('https://github.com/o/r/commit/abc1234');
    expect(commit['Browse files at this commit']).toBe('https://github.com/o/r/tree/abc1234');
    expect(commit['Commit as a patch']).toBe('https://github.com/o/r/commit/abc1234.patch');
    expect(commit['Download ZIP']).toBe('https://github.com/o/r/archive/abc1234.zip');
  });

  it('keeps encoded characters encoded in links', () => {
    expect(links('https://github.com/o/r/blob/main/caf%C3%A9.md')['Raw file']).toBe(
      'https://raw.githubusercontent.com/o/r/main/caf%C3%A9.md',
    );
  });
});

describe('inspect', () => {
  it('summarises and shows decoded parts', () => {
    const result = inspect('https://github.com/o/r/blob/main/caf%C3%A9.md#L2');
    expect(result.summary?.text).toBe('File in o/r');
    expect(rows(result, 'Parts')).toEqual({
      Owner: 'o',
      Repository: 'r',
      'Points to': 'File',
      'Branch, tag or commit': 'main',
      Path: 'café.md',
      Lines: '2 to 2',
    });
    expect(result.sections.some((x) => x.kind === 'note' && x.text.includes('slash'))).toBe(true);
  });

  it('notes the default branch for a plain repository', () => {
    const result = inspect('github.com/o/r');
    expect(result.summary?.text).toBe('Repository in o/r');
    expect(result.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'No branch is named in the link, so the archives are of the default branch (HEAD).',
    });
  });
});

describe('hostile and unusual input', () => {
  it('refuses look-alike hosts and scripts', () => {
    expect(() => parseGithubUrl('https://github.com.evil.example/a/b')).toThrow();
    expect(() => parseGithubUrl('https://evilgithub.com/a/b')).toThrow();
    expect(() => parseGithubUrl('javascript:alert(1)//github.com/a/b')).toThrow();
    expect(() => parseGithubUrl('https://github.com/a/..')).toThrow();
  });

  it('reads a reversed line range and keeps a percent-encoded ref', () => {
    const t = parseGithubUrl('https://github.com/o/r/blob/feature%2Fx/src/a.ts#L10-L5');
    expect(t.lines).toEqual({ start: 5, end: 10 });
    expect(links(' github.com/o/r/blob/feature%2Fx/src/a.ts ')['Raw file']).toBe(
      'https://raw.githubusercontent.com/o/r/feature%2Fx/src/a.ts',
    );
  });

  it('reads ssh, git+ and scp forms', () => {
    expect(parseGithubUrl('ssh://git@github.com/o/r.git')).toMatchObject({ owner: 'o', repo: 'r' });
    expect(parseGithubUrl('git+https://github.com/o/r.git')).toMatchObject({ repo: 'r' });
    expect(parseGithubUrl('git@github.com:o/r.git')).toMatchObject({ owner: 'o', repo: 'r' });
  });
});
