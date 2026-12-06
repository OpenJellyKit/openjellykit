import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type GithubKind =
  | 'repository'
  | 'file'
  | 'directory'
  | 'ref'
  | 'commit'
  | 'tag'
  | 'asset'
  | 'pull'
  | 'issue'
  | 'section';

export type GithubTarget = {
  owner: string;
  repo: string;
  kind: GithubKind;
  /** Branch, tag or commit as it appears in the address (still percent-encoded). */
  ref: string | null;
  /** Path segments after the ref, still percent-encoded. */
  path: string[];
  lines: { start: number; end: number } | null;
  number: number | null;
  section: string | null;
};

const MAX_LENGTH = 4096;
const OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SCP_FORM = /^(?:[A-Za-z0-9._-]+@)?github\.com:(.+)$/i;
const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;

// First path segments on github.com that are site pages, not accounts.
const RESERVED = new Set([
  'about',
  'account',
  'apps',
  'codespaces',
  'collections',
  'contact',
  'customer-stories',
  'dashboard',
  'enterprise',
  'events',
  'explore',
  'features',
  'issues',
  'login',
  'logout',
  'marketplace',
  'new',
  'notifications',
  'orgs',
  'organizations',
  'pricing',
  'pulls',
  'search',
  'security',
  'settings',
  'signup',
  'site',
  'sponsors',
  'stars',
  'topics',
  'trending',
]);

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function checkNames(owner: string, rawRepo: string): { owner: string; repo: string } {
  if (RESERVED.has(owner.toLowerCase())) throw new ToolError(s.notRepo);
  if (!OWNER.test(owner)) throw new ToolError(s.badOwner(decode(owner)));
  const repo = rawRepo.replace(/\.git$/i, '');
  if (!REPO.test(repo) || repo === '.' || repo === '..') {
    throw new ToolError(s.badRepo(decode(rawRepo)));
  }
  return { owner, repo };
}

function target(owner: string, repo: string, extra: Partial<GithubTarget> = {}): GithubTarget {
  return {
    owner,
    repo,
    kind: 'repository',
    ref: null,
    path: [],
    lines: null,
    number: null,
    section: null,
    ...extra,
  };
}

function readLines(hash: string): GithubTarget['lines'] {
  const match = /^#L(\d+)(?:C\d+)?(?:-L(\d+)(?:C\d+)?)?$/.exec(hash);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] === undefined ? start : Number(match[2]);
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

function readRepoPath(owner: string, repo: string, rest: string[], hash: string): GithubTarget {
  const [head, second, third, fourth] = rest;
  switch (head) {
    case undefined:
      return target(owner, repo);
    case 'blob':
    case 'raw':
    case 'blame':
    case 'tree': {
      if (second === undefined) return target(owner, repo);
      const path = rest.slice(2);
      const kind = path.length === 0 ? 'ref' : head === 'tree' ? 'directory' : 'file';
      return target(owner, repo, {
        kind,
        ref: second,
        path,
        lines: kind === 'file' ? readLines(hash) : null,
      });
    }
    case 'commit':
      return second === undefined
        ? target(owner, repo, { kind: 'section', section: head })
        : target(owner, repo, { kind: 'commit', ref: second });
    case 'commits':
      return second === undefined
        ? target(owner, repo, { kind: 'section', section: head })
        : target(owner, repo, { kind: 'ref', ref: rest.slice(1).join('/') });
    case 'releases':
      if (second === 'tag' && third !== undefined) {
        return target(owner, repo, { kind: 'tag', ref: third });
      }
      if (second === 'download' && third !== undefined && fourth !== undefined) {
        return target(owner, repo, { kind: 'asset', ref: third, path: rest.slice(3) });
      }
      return target(owner, repo, { kind: 'section', section: head });
    case 'archive': {
      let parts = rest.slice(1);
      if (parts[0] === 'refs' && (parts[1] === 'heads' || parts[1] === 'tags')) {
        parts = parts.slice(2);
      }
      const ref = parts.join('/').replace(/\.(zip|tar\.gz)$/i, '');
      return ref === ''
        ? target(owner, repo, { kind: 'section', section: head })
        : target(owner, repo, { kind: 'ref', ref });
    }
    case 'pull':
    case 'issues':
      if (second !== undefined && /^\d{1,9}$/.test(second)) {
        return target(owner, repo, {
          kind: head === 'pull' ? 'pull' : 'issue',
          number: Number(second),
        });
      }
      return target(owner, repo, { kind: 'section', section: head });
    default:
      return target(owner, repo, { kind: 'section', section: decode(head) });
  }
}

/** Reads any kind of GitHub address into its parts. Pure string work: nothing is fetched. */
export function parseGithubUrl(input: string): GithubTarget {
  let text = input.trim();
  if (text === '') throw new ToolError(s.empty);
  if (text.length > MAX_LENGTH) throw new ToolError(s.tooLong);
  if (/\s/.test(text)) throw new ToolError(s.oneAtATime);
  text = text.replace(/^git\+/i, '');

  const scp = SCP_FORM.exec(text);
  if (scp && !SCHEME.test(text)) {
    const segments = (scp[1] ?? '').split('/').filter(Boolean);
    const [owner, repo] = segments;
    if (owner === undefined || repo === undefined || segments.length > 2) {
      throw new ToolError(s.notRepo);
    }
    const names = checkNames(owner, repo);
    return target(names.owner, names.repo);
  }

  const scheme = SCHEME.exec(text)?.[1]?.toLowerCase();
  if (scheme === undefined) text = code`https://${text}`;
  else if (!['http', 'https', 'ssh', 'git'].includes(scheme)) {
    throw new ToolError(s.badScheme(scheme));
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new ToolError(s.notAUrl(input.trim()));
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'gist.github.com') throw new ToolError(s.gist);

  if (host === 'raw.githubusercontent.com') {
    const [owner, repo, ...rest] = segments;
    if (owner === undefined || repo === undefined) throw new ToolError(s.rawIncomplete);
    const names = checkNames(owner, repo);
    let parts = rest;
    if (parts[0] === 'refs' && (parts[1] === 'heads' || parts[1] === 'tags')) {
      parts = parts.slice(2);
    }
    const [ref, ...path] = parts;
    if (ref === undefined || path.length === 0) throw new ToolError(s.rawIncomplete);
    return target(names.owner, names.repo, { kind: 'file', ref, path });
  }

  if (host !== 'github.com' && host !== 'www.github.com') {
    throw new ToolError(s.notGithub(host || input.trim()));
  }
  const [owner, repo, ...rest] = segments;
  if (owner === undefined) throw new ToolError(s.notRepo);
  if (repo === undefined) {
    if (RESERVED.has(owner.toLowerCase())) throw new ToolError(s.notRepo);
    throw new ToolError(s.accountOnly(decode(owner)));
  }
  const names = checkNames(owner, repo);
  return readRepoPath(names.owner, names.repo, rest, url.hash);
}

export type GithubLinks = { label: string; url: string }[];

export function githubLinks(t: GithubTarget): GithubLinks {
  const base = code`https://github.com/${t.owner}/${t.repo}`;
  const path = t.path.join('/');
  const links: GithubLinks = [{ label: s.repositoryPage, url: base }];

  if (t.kind === 'file' && t.ref) {
    const lines = t.lines
      ? t.lines.start === t.lines.end
        ? code`#L${t.lines.start}`
        : code`#L${t.lines.start}-L${t.lines.end}`
      : '';
    links.push({ label: s.pageLink, url: code`${base}/blob/${t.ref}/${path}${lines}` });
    links.push({
      label: s.rawFile,
      url: code`https://raw.githubusercontent.com/${t.owner}/${t.repo}/${t.ref}/${path}`,
    });
  } else if (t.kind === 'directory' && t.ref) {
    links.push({ label: s.pageLink, url: code`${base}/tree/${t.ref}/${path}` });
  } else if (t.kind === 'commit' && t.ref) {
    links.push({ label: s.pageLink, url: code`${base}/commit/${t.ref}` });
    links.push({ label: s.browseAtCommit, url: code`${base}/tree/${t.ref}` });
    links.push({ label: s.patch, url: code`${base}/commit/${t.ref}.patch` });
  } else if (t.kind === 'tag' && t.ref) {
    links.push({ label: s.pageLink, url: code`${base}/releases/tag/${t.ref}` });
  } else if (t.kind === 'asset' && t.ref) {
    links.push({ label: s.pageLink, url: code`${base}/releases/download/${t.ref}/${path}` });
  } else if (t.kind === 'pull' && t.number !== null) {
    links.push({ label: s.pageLink, url: code`${base}/pull/${t.number}` });
  } else if (t.kind === 'issue' && t.number !== null) {
    links.push({ label: s.pageLink, url: code`${base}/issues/${t.number}` });
  } else if (t.kind === 'ref' && t.ref) {
    links.push({ label: s.pageLink, url: code`${base}/tree/${t.ref}` });
  }

  links.push(
    { label: s.cloneHttps, url: code`${base}.git` },
    { label: s.cloneSsh, url: code`git@github.com:${t.owner}/${t.repo}.git` },
    { label: s.cloneCli, url: code`gh repo clone ${t.owner}/${t.repo}` },
  );
  // Only branches, tags and commits can be archived; a pull request or issue number cannot.
  const archiveRef = t.ref ?? 'HEAD';
  links.push(
    { label: s.zip, url: code`${base}/archive/${archiveRef}.zip` },
    { label: s.tarball, url: code`${base}/archive/${archiveRef}.tar.gz` },
  );
  return links;
}

const KIND_LABELS: Record<GithubKind, string> = {
  repository: s.kindRepository,
  file: s.kindFile,
  directory: s.kindDirectory,
  ref: s.kindRef,
  commit: s.kindCommit,
  tag: s.kindTag,
  asset: s.kindAsset,
  pull: s.kindPull,
  issue: s.kindIssue,
  section: s.kindSection,
};

export function inspect(text: string): Readout {
  const t = parseGithubUrl(text);
  const kind = KIND_LABELS[t.kind];
  const parts: ReadoutRow[] = [
    { label: s.owner, value: t.owner, mono: true, copy: true },
    { label: s.repository, value: t.repo, mono: true, copy: true },
    { label: s.kind, value: kind },
  ];
  if (t.ref) parts.push({ label: s.ref, value: decode(t.ref), mono: true, copy: true });
  if (t.path.length > 0) {
    parts.push({ label: s.path, value: t.path.map(decode).join('/'), mono: true, copy: true });
  }
  if (t.lines) parts.push({ label: s.lines, value: s.lineRange(t.lines.start, t.lines.end) });
  if (t.number !== null) parts.push({ label: s.number, value: String(t.number), mono: true });
  if (t.section) parts.push({ label: s.section, value: t.section, mono: true });

  const notes: ReadoutSection[] = [];
  if ((t.kind === 'file' || t.kind === 'directory') && t.ref) {
    notes.push({ kind: 'note', tone: 'info', text: s.slashNote });
  }
  if (!t.ref) notes.push({ kind: 'note', tone: 'info', text: s.defaultBranchArchive });

  return {
    summary: { tone: 'ok', text: s.summary(kind, code`${t.owner}/${t.repo}`) },
    sections: [
      { kind: 'rows', title: s.parts, rows: parts },
      {
        kind: 'rows',
        title: s.links,
        rows: githubLinks(t).map((link) => ({
          label: link.label,
          value: link.url,
          mono: true,
          copy: true,
        })),
      },
      ...notes,
    ],
  };
}
