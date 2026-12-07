import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildGitignore, filterTemplates } from './logic';
import { fields } from './options';
import { TEMPLATES } from './templates';

describe('buildGitignore', () => {
  it('writes one headed section per template', () => {
    const result = buildGitignore(['rust', 'macos']);
    expect(
      result.text.startsWith('# Rust\ntarget/\n**/*.rs.bk\n*.pdb\n\n# macOS\n.DS_Store\n'),
    ).toBe(true);
    expect(result.text.endsWith('.VolumeIcon.icns\n')).toBe(true);
    expect(result.sections).toBe(2);
    expect(result.patterns).toBe(13);
    expect(result.removed).toBe(0);
  });

  it('follows the catalogue order, not the order of selection', () => {
    const a = buildGitignore(['macos', 'rust']).text;
    const b = buildGitignore(['rust', 'macos']).text;
    expect(a).toBe(b);
  });

  it('removes patterns that an earlier section already has', () => {
    const result = buildGitignore(['python', 'cpp']);
    // build/ and *.so are in both; C and C++ comes after Python in the catalogue.
    expect(result.removed).toBe(2);
    const lines = result.text.split('\n');
    expect(lines.filter((line) => line === 'build/')).toHaveLength(1);
    expect(lines.filter((line) => line === '*.so')).toHaveLength(1);
  });

  it('drops a section left empty by deduplication', () => {
    const result = buildGitignore(['vim', 'emacs', 'linux']);
    expect(result.text).toContain('# Linux\n.fuse_hidden*');
    expect(result.text.match(/\*~/g)).toHaveLength(1);
    expect(buildGitignore(['go', 'php']).text).toContain('# PHP\n.phpunit.result.cache');
  });

  it('adds custom patterns last, deduplicated, keeping comments', () => {
    const result = buildGitignore(
      ['node'],
      '# mine\r\nnode_modules/\nsecrets/  \n\n  \nсекрет/ 🚀\n',
    );
    expect(result.text.endsWith('# Custom\n# mine\nsecrets/\nсекрет/ 🚀\n')).toBe(true);
    expect(result.removed).toBe(1);
  });

  it('gives nothing for nothing', () => {
    expect(buildGitignore([])).toEqual({ text: '', sections: 0, patterns: 0, removed: 0 });
    expect(buildGitignore([], '# only a comment\n\n').text).toBe('');
    expect(buildGitignore(['__proto__', 'constructor', 'nope']).text).toBe('');
  });

  it('keeps negations after the pattern they re-include', () => {
    const text = buildGitignore(['java', 'gradle']).text;
    expect(text.indexOf('*.jar')).toBeLessThan(text.indexOf('!gradle/wrapper/gradle-wrapper.jar'));
    const env = buildGitignore(['env']).text;
    expect(env.indexOf('.env.*')).toBeLessThan(env.indexOf('!.env.example'));
  });

  it('keeps a repeated pattern that comes after a negation, since it re-ignores', () => {
    const text = buildGitignore(['vscode'], '.vscode/*').text;
    expect(text.endsWith('# Custom\n.vscode/*\n')).toBe(true);
    const own = buildGitignore([], 'build/\n!build/keep\nbuild/').text;
    expect(own).toBe('# Custom\nbuild/\n!build/keep\nbuild/\n');
    const jar = buildGitignore(['java', 'gradle'], '*.jar\nout/').text;
    expect(jar.endsWith('# Custom\n*.jar\n')).toBe(true);
  });

  it('matches anchored and unanchored wildcard patterns when checking negations', () => {
    // Anchored pattern with a slash does not match a deeper path.
    const anchoredMiss = buildGitignore([], 'foo/*.log\n!a/foo/bar.log\nfoo/*.log');
    expect(anchoredMiss.text).toBe('# Custom\nfoo/*.log\n!a/foo/bar.log\n');
    expect(anchoredMiss.removed).toBe(1);
    // Anchored pattern matching the exact path depth keeps the re-ignore.
    const anchoredHit = buildGitignore([], 'foo/*.log\n!foo/bar.log\nfoo/*.log');
    expect(anchoredHit.text).toBe('# Custom\nfoo/*.log\n!foo/bar.log\nfoo/*.log\n');
    expect(anchoredHit.removed).toBe(0);
    // Unanchored pattern without a slash matches a basename at any depth.
    const unanchoredHit = buildGitignore([], '*.tmp\n!deep/dir/cache.tmp\n*.tmp');
    expect(unanchoredHit.text).toBe('# Custom\n*.tmp\n!deep/dir/cache.tmp\n*.tmp\n');
    // Unanchored wildcard does not match across path separators.
    const noSlashCross = buildGitignore([], 'a*b\n!a/b\na*b');
    expect(noSlashCross.text).toBe('# Custom\na*b\n!a/b\n');
  });

  it('evaluates pathological multi-wildcard patterns in linear-ish time without ReDoS', () => {
    const hostile = `${'a*'.repeat(30)}b`;
    const negation = `!${'a'.repeat(40)}`;
    const custom = `${hostile}\n${negation}\n${hostile}`;
    const started = performance.now();
    const result = buildGitignore([], custom);
    const elapsed = performance.now() - started;
    expect(result.text).toBe(`# Custom\n${hostile}\n${negation}\n`);
    expect(elapsed).toBeLessThan(10);
  });

  it('handles every template at once and a very large custom list', () => {
    const custom = Array.from({ length: 20_000 }, (_, i) => `file-${i % 5_000}.tmp`).join('\n');
    const result = buildGitignore(
      TEMPLATES.map((template) => template.id),
      custom,
    );
    expect(result.sections).toBe(TEMPLATES.length + 1);
    expect(result.removed).toBeGreaterThanOrEqual(15_000);
    const patterns = result.text.split('\n').filter((line) => line && !line.startsWith('#'));
    expect(new Set(patterns).size).toBe(patterns.length);
  });
});

describe('catalogue', () => {
  it('has unique ids and no duplicate patterns inside a template', () => {
    const ids = TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of TEMPLATES) {
      expect(new Set(template.lines).size, template.id).toBe(template.lines.length);
      expect(template.lines.length, template.id).toBeGreaterThan(0);
    }
  });

  it('has a field for every template plus custom', () => {
    expect(Object.keys(fields)).toHaveLength(TEMPLATES.length + 1);
    const defaults = defaultValues(fields) as Record<string, unknown>;
    expect(TEMPLATES.filter((template) => defaults[template.id] === true).map((t) => t.id)).toEqual(
      ['node', 'vscode', 'macos', 'env'],
    );
  });
});

describe('filterTemplates', () => {
  it('matches labels, ids and aliases, case-insensitively', () => {
    expect(filterTemplates('PYTHON').map((t) => t.id)).toEqual(['python']);
    expect(filterTemplates('pycharm').map((t) => t.id)).toEqual(['jetbrains']);
    expect(filterTemplates('c#').map((t) => t.id)).toEqual(['dotnet']);
    expect(filterTemplates('vue').map((t) => t.id)).toEqual(['nuxt', 'vite']);
  });

  it('returns everything for an empty query and nothing for a miss', () => {
    expect(filterTemplates('   ')).toHaveLength(TEMPLATES.length);
    expect(filterTemplates('cobol')).toEqual([]);
  });
});
