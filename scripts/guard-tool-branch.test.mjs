import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkPaths, parseArgs, run } from './guard-tool-branch.mjs';

const CATEGORIES = ['code', 'pdf', 'text'];
const SCRIPT = fileURLToPath(new URL('./guard-tool-branch.mjs', import.meta.url));

describe('checkPaths', () => {
  it('accepts files inside tool folders of an allowed category', () => {
    const result = checkPaths(
      ['src/tools/text/slug-generator/meta.ts', 'src/tools/text/slug-generator/parts/a.ts'],
      { allowed: ['text'] },
    );
    expect(result).toEqual({ offending: [], reasons: {}, tools: ['text/slug-generator'] });
  });

  it('rejects changes to a tool that already exists unless it is named, and symlinks', () => {
    const result = checkPaths(
      [
        'src/tools/text/case-converter/logic.ts',
        'src/tools/text/case-converter/Tool.tsx',
        'src/tools/text/word-counter/logic.ts',
        'src/tools/text/new-tool/meta.ts',
        'src/tools/text/new-tool/x.ts',
      ],
      {
        allowed: ['text'],
        existing: ['text/case-converter', 'text/word-counter'],
        editable: ['text/word-counter'],
        symlinks: ['src/tools/text/new-tool/x.ts'],
      },
    );
    expect(result.offending).toEqual([
      'src/tools/text/case-converter/Tool.tsx',
      'src/tools/text/case-converter/logic.ts',
      'src/tools/text/new-tool/x.ts',
    ]);
    expect(result.reasons['src/tools/text/case-converter/logic.ts']).toMatch(/already exists/);
    expect(result.reasons['src/tools/text/new-tool/x.ts']).toBe('a symbolic link');
    expect(result.tools).toEqual(['text/new-tool', 'text/word-counter']);
  });

  it('rejects everything else, sorted and without duplicates', () => {
    const result = checkPaths(
      [
        'src/tools/text/slug-generator/Tool.tsx',
        'package.json',
        'src/tools/pdf/merge-pdf/logic.ts',
        'src/lib/text.ts',
        'package.json',
        'src/tools/text/notes.md',
        'src/tools/text/Bad_Name/meta.ts',
        'src/tools/textual/x/meta.ts',
        'pnpm-lock.yaml',
      ],
      { allowed: ['text'] },
    );
    expect(result.tools).toEqual(['text/slug-generator']);
    expect(result.offending).toEqual([
      'package.json',
      'pnpm-lock.yaml',
      'src/lib/text.ts',
      'src/tools/pdf/merge-pdf/logic.ts',
      'src/tools/text/Bad_Name/meta.ts',
      'src/tools/text/notes.md',
      'src/tools/textual/x/meta.ts',
    ]);
  });

  it('treats several allowed categories as a union', () => {
    const result = checkPaths(['src/tools/pdf/a/meta.ts', 'src/tools/code/b/meta.ts'], {
      allowed: ['pdf', 'code'],
    });
    expect(result.offending).toEqual([]);
    expect(result.tools).toEqual(['code/b', 'pdf/a']);
  });

  it('refuses a tool that existed before the branch, unless the branch was given it', () => {
    const paths = [
      'src/tools/calc/unit-converter/options.ts',
      'src/tools/calc/km-to-miles/meta.ts',
    ];
    const existing = ['calc/unit-converter'];
    const refused = checkPaths(paths, { allowed: ['calc'], existing });
    expect(refused.offending).toEqual(['src/tools/calc/unit-converter/options.ts']);
    expect(refused.tools).toEqual(['calc/km-to-miles']);
    expect(
      checkPaths(paths, { allowed: ['calc'], existing, editable: ['calc/unit-converter'] }),
    ).toEqual({ offending: [], reasons: {}, tools: ['calc/km-to-miles', 'calc/unit-converter'] });
  });
});

describe('engines', () => {
  const paths = [
    'src/tools/pdf/split-pdf/logic.ts',
    'src/engines/pdf-pages/index.ts',
    'src/engines/pdf-pages/index.test.ts',
    'src/engines/csv/index.ts',
  ];

  it('are off limits unless the branch was given them', () => {
    expect(checkPaths(paths, { allowed: ['pdf'] }).offending).toEqual([
      'src/engines/csv/index.ts',
      'src/engines/pdf-pages/index.test.ts',
      'src/engines/pdf-pages/index.ts',
    ]);
  });

  it('are allowed by family, and only that family', () => {
    const result = checkPaths(paths, { allowed: ['pdf'], engines: ['pdf-pages'] });
    expect(result.offending).toEqual(['src/engines/csv/index.ts']);
    expect(result.tools).toEqual(['pdf/split-pdf']);
  });

  it('never cover a stray file at the top of src/engines', () => {
    const result = checkPaths(['src/engines/notes.md'], { allowed: [], engines: ['notes.md'] });
    expect(result.offending).toEqual(['src/engines/notes.md']);
    expect(result.tools).toEqual([]);
  });

  it('refuse a symbolic link inside a given engine', () => {
    const result = checkPaths(['src/engines/pdf-pages/x.ts'], {
      allowed: [],
      engines: ['pdf-pages'],
      symlinks: ['src/engines/pdf-pages/x.ts'],
    });
    expect(result.offending).toEqual(['src/engines/pdf-pages/x.ts']);
    expect(result.reasons['src/engines/pdf-pages/x.ts']).toBe('a symbolic link');
  });

  it('are read from --engine, repeated or comma-separated', () => {
    expect(parseArgs(['--engine', 'pdf-pages,csv', '--engine=base64'], CATEGORIES).engines).toEqual(
      ['pdf-pages', 'csv', 'base64'],
    );
    expect(() => parseArgs(['--engine', '../lib'], CATEGORIES)).toThrow(/not an engine family/);
    expect(() => parseArgs(['--engine'], CATEGORIES)).toThrow('--engine needs an engine family');
  });
});

describe('parseArgs', () => {
  it('defaults to main and no restriction', () => {
    expect(parseArgs([], CATEGORIES)).toEqual({
      base: 'main',
      allow: [],
      engines: [],
      edit: [],
      help: false,
    });
  });

  it('reads --base, --edit and repeated or comma-separated --allow', () => {
    expect(
      parseArgs(
        ['--base', 'origin/main', '--allow', 'pdf,text', '--allow=code', '--edit', 'text/a-b'],
        CATEGORIES,
      ),
    ).toEqual({
      base: 'origin/main',
      allow: ['pdf', 'text', 'code'],
      engines: [],
      edit: ['text/a-b'],
      help: false,
    });
  });

  it('reads --tool as --edit, repeated or comma-separated, and checks the ids', () => {
    expect(parseArgs(['--tool', 'code/a,text/b', '--tool=pdf/c'], CATEGORIES).edit).toEqual([
      'code/a',
      'text/b',
      'pdf/c',
    ]);
    expect(() => parseArgs(['--tool', 'unit-converter'], CATEGORIES)).toThrow(/<category>\/<slug>/);
  });

  it('rejects unknown categories and arguments', () => {
    expect(() => parseArgs(['--allow', 'games'], CATEGORIES)).toThrow(/not a category/);
    expect(() => parseArgs(['--force'], CATEGORIES)).toThrow(/unknown argument/);
    expect(() => parseArgs(['--edit', 'text'], CATEGORIES)).toThrow(/<category>\/<slug>/);
    expect(() => parseArgs(['--edit', 'games/x'], CATEGORIES)).toThrow(/<category>\/<slug>/);
  });

  it('refuses --allow without a value instead of allowing every category', () => {
    expect(() => parseArgs(['--allow'], CATEGORIES)).toThrow('--allow needs a category');
    expect(() => parseArgs(['--allow='], CATEGORIES)).toThrow('--allow needs a category');
    expect(() => parseArgs(['--allow', ''], CATEGORIES)).toThrow('--allow needs a category');
    expect(() => parseArgs(['--allow', '--base', 'main'], CATEGORIES)).toThrow(
      '--allow needs a category',
    );
    expect(() => parseArgs(['--base'], CATEGORIES)).toThrow('--base needs');
  });
});

describe('against a real repository', () => {
  const temporary = [];
  afterEach(() => {
    for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function git(cwd, ...args) {
    const result = spawnSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    );
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout;
  }

  function write(root, file, content = 'x\n') {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }

  function repo() {
    const root = mkdtempSync(path.join(tmpdir(), 'guard-'));
    temporary.push(root);
    git(root, 'init', '--quiet', '--initial-branch', 'main');
    write(
      root,
      'src/content/categories.ts',
      "export const CATEGORY_IDS = ['code', 'pdf', 'text'] as const;\n",
    );
    write(root, 'package.json', '{}\n');
    write(root, 'src/tools/text/case-converter/meta.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'base');
    git(root, 'switch', '--quiet', '-c', 'tool/text-1');
    return root;
  }

  it('passes a branch that only adds tool folders, committed or not', () => {
    const root = repo();
    write(root, 'src/tools/text/slug-generator/meta.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'add tool');
    write(root, 'src/tools/text/line-sorter/logic.ts');

    const outcome = run(['--allow', 'text'], root);
    expect(outcome.offending).toEqual([]);
    expect(outcome.tools).toEqual(['text/line-sorter', 'text/slug-generator']);
    expect(outcome.committed).toEqual(['src/tools/text/slug-generator/meta.ts']);
    expect(outcome.uncommitted).toEqual(['src/tools/text/line-sorter/logic.ts']);
  });

  it('reports committed, staged, unstaged and untracked files outside the folder', () => {
    const root = repo();
    write(root, 'src/tools/text/slug-generator/meta.ts');
    write(root, 'src/lib/shared.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'add tool and a shared file');
    write(root, 'package.json', '{"changed":true}\n');
    write(root, 'notes.txt');
    write(root, 'src/tools/pdf/merge-pdf/meta.ts');
    git(root, 'add', 'src/tools/pdf/merge-pdf/meta.ts');

    const outcome = run(['--allow', 'text'], root);
    expect(outcome.offending).toEqual([
      'notes.txt',
      'package.json',
      'src/lib/shared.ts',
      'src/tools/pdf/merge-pdf/meta.ts',
    ]);
    // Without --allow, any tool folder is acceptable; shared files still are not.
    expect(run([], root).offending).toEqual(['notes.txt', 'package.json', 'src/lib/shared.ts']);
  });

  it('refuses changes to a tool that was there before the branch', () => {
    const root = repo();
    write(root, 'src/tools/text/case-converter/options.ts');
    write(root, 'src/tools/text/upper-case/meta.ts');
    const outcome = run(['--allow', 'text'], root);
    expect(outcome.offending).toEqual(['src/tools/text/case-converter/options.ts']);
    expect(outcome.existingTouched).toEqual(['text/case-converter']);
    expect(outcome.tools).toEqual(['text/upper-case']);
    expect(run(['--allow', 'text', '--tool', 'text/case-converter'], root).offending).toEqual([]);

    const failed = spawnSync(process.execPath, [SCRIPT, '--allow', 'text'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(failed.status).toBe(1);
    expect(failed.stderr).toMatch(/text\/case-converter existed before this branch/);
  });

  it('checks both ends of a rename and deletions', () => {
    const root = repo();
    mkdirSync(path.join(root, 'src/tools/code'), { recursive: true });
    git(root, 'mv', 'src/tools/text/case-converter', 'src/tools/code/case-converter');
    git(root, 'rm', '--quiet', 'package.json');
    git(root, 'commit', '--quiet', '-m', 'move');
    expect(run(['--allow', 'code'], root).offending).toEqual([
      'package.json',
      'src/tools/text/case-converter/meta.ts',
    ]);
  });

  it('ignores commits that landed on the base after the branch left it', () => {
    const root = repo();
    write(root, 'src/tools/text/slug-generator/meta.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'add tool');
    git(root, 'switch', '--quiet', 'main');
    write(root, 'src/lib/later.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'shared change on main');
    git(root, 'switch', '--quiet', 'tool/text-1');
    expect(run(['--allow', 'text'], root).offending).toEqual([]);
  });

  it('refuses changes to, or deletion of, a tool that already exists in the category', () => {
    const root = repo();
    write(root, 'src/tools/text/case-converter/meta.ts', 'x\nchanged\n');
    write(root, 'src/tools/text/new-tool/meta.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'retitle an existing tool');
    expect(run(['--allow', 'text'], root).offending).toEqual([
      'src/tools/text/case-converter/meta.ts',
    ]);
    // Naming the tool makes the change deliberate.
    expect(run(['--allow', 'text', '--edit', 'text/case-converter'], root).offending).toEqual([]);

    git(root, 'rm', '--quiet', 'src/tools/text/case-converter/meta.ts');
    expect(run(['--allow', 'text'], root).offending).toEqual([
      'src/tools/text/case-converter/meta.ts',
    ]);
  });

  it('refuses symbolic links inside a tool folder, committed or not', () => {
    const root = repo();
    write(root, 'src/lib/x.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'shared file');
    git(root, 'switch', '--quiet', 'main');
    git(root, 'merge', '--quiet', '--ff-only', 'tool/text-1');
    git(root, 'switch', '--quiet', 'tool/text-1');
    mkdirSync(path.join(root, 'src/tools/text/new-tool'), { recursive: true });
    symlinkSync('../../../lib/x.ts', path.join(root, 'src/tools/text/new-tool/x.ts'));
    const untracked = run(['--allow', 'text'], root);
    expect(untracked.offending).toEqual(['src/tools/text/new-tool/x.ts']);
    expect(untracked.reasons['src/tools/text/new-tool/x.ts']).toBe('a symbolic link');

    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'link');
    expect(run(['--allow', 'text'], root).offending).toEqual(['src/tools/text/new-tool/x.ts']);
  });

  it('refuses a submodule, which brings in code from outside the repository', () => {
    const root = repo();
    const commit = git(root, 'rev-parse', 'HEAD').trim();
    git(
      root,
      'update-index',
      '--add',
      '--cacheinfo',
      `160000,${commit},src/tools/text/new-tool/lib`,
    );
    git(root, 'commit', '--quiet', '-m', 'submodule');
    const outcome = run(['--allow', 'text'], root);
    expect(outcome.offending).toEqual(['src/tools/text/new-tool/lib']);
    expect(outcome.reasons['src/tools/text/new-tool/lib']).toBe('a submodule');
  });

  it('uses origin/main when local main was left behind by a fetch', () => {
    const root = repo();
    git(root, 'switch', '--quiet', 'main');
    const stale = git(root, 'rev-parse', 'HEAD').trim();
    write(root, 'src/lib/x.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'upstream change');
    git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(root, 'switch', '--quiet', '-c', 'tool/text-2');
    git(root, 'branch', '--quiet', '-f', 'main', stale);
    write(root, 'src/tools/text/new-tool/meta.ts');
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'add tool');

    const outcome = run(['--allow', 'text'], root);
    expect(outcome.ref).toBe('origin/main');
    expect(outcome.offending).toEqual([]);
  });

  it('exits 1 and prints the offending paths from the command line', () => {
    const root = repo();
    write(root, 'vercel.json', '{}\n');
    const failed = spawnSync(process.execPath, [SCRIPT, '--allow', 'text'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('vercel.json  (not committed)');

    rmSync(path.join(root, 'vercel.json'));
    write(root, 'src/tools/text/slug-generator/meta.ts');
    const passed = spawnSync(process.execPath, [SCRIPT, '--allow', 'text'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(passed.status).toBe(0);
    expect(passed.stdout).toContain('all inside src/tools/text/<slug>/');
  });

  it('explains a missing base instead of passing', () => {
    const root = repo();
    const result = spawnSync(process.execPath, [SCRIPT, '--base', 'nope'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('base "nope" does not exist');
  });
});
