import { describe, expect, it } from 'vitest';
import {
  ALLOW_EVERYTHING,
  toQpdfPermissions,
  type QpdfPermissions,
  type QpdfReport,
  type SecurityEngine,
  type SecurityState,
} from '@/engines/pdf-security';
import { isToolError, ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  NO_PASSWORDS,
  modeProblem,
  needsCurrentPassword,
  passwordProblems,
  requestFor,
  runMode,
  visibleProblems,
  type Passwords,
  type Phase,
} from './logic';
import { choosesPermissions, fields, type Options } from './options';
import { s } from './strings';

/*
 * The engine itself (qpdf, real files) is tested in src/engines/pdf-security.
 * Here a stand-in engine keeps a file's protection as JSON, so the tests can
 * follow what each mode asks of it and what it hands back.
 */
type FakeFile = { user: string; owner: string; permissions: QpdfPermissions } | null;

const ALL = toQpdfPermissions(ALLOW_EVERYTHING);
const NOTHING: QpdfPermissions = {
  printing: 'none',
  copying: false,
  editing: false,
  annotating: false,
  fillingForms: false,
  assembling: false,
};

const encode = (file: FakeFile) => new TextEncoder().encode(JSON.stringify(file));
const decode = (bytes: Blob | Uint8Array) =>
  JSON.parse(new TextDecoder().decode(bytes as Uint8Array)) as FakeFile;

function fakeEngine(log: string[] = []): SecurityEngine {
  function open(file: FakeFile, password: string | undefined): 'user' | 'owner' {
    if (!file) return 'user';
    if (password !== undefined && password === file.owner) return 'owner';
    if ((password ?? '') === file.user) return 'user';
    throw new ToolError(password ? 'wrong password' : 'password needed');
  }
  return {
    async check(input, password) {
      const file = decode(input);
      log.push(`check:${password ?? ''}`);
      if (!file) {
        return {
          encrypted: false,
          passwordRequired: false,
          ownerPasswordMatched: false,
          userPasswordMatched: false,
          bits: 0,
          method: 'none',
          permissions: ALL,
          warnings: false,
        } satisfies QpdfReport;
      }
      if (file.user !== '' && password === undefined) {
        return {
          encrypted: true,
          passwordRequired: true,
          ownerPasswordMatched: false,
          userPasswordMatched: false,
          bits: 0,
          method: 'unknown',
          permissions: ALL,
          warnings: false,
        };
      }
      const matched = open(file, password);
      return {
        encrypted: true,
        passwordRequired: false,
        ownerPasswordMatched: matched === 'owner' || file.owner === file.user,
        userPasswordMatched: matched === 'user' || file.owner === file.user,
        bits: 256,
        method: 'AESv3',
        permissions: { ...file.permissions },
        warnings: false,
      };
    },
    async write(job, input, password) {
      const file = decode(input);
      const opening = job.kind === 'decrypt' ? job.password : password;
      log.push(`${job.kind}:${opening ?? ''}`);
      open(file, opening);
      if (job.kind === 'decrypt') return encode(null);
      return encode({
        user: job.userPassword,
        owner: job.ownerPassword,
        permissions: job.permissions,
      });
    },
  };
}

const options = (overrides: Partial<Options> = {}): Options => ({
  ...defaultValues(fields),
  ...overrides,
});

const typed = (overrides: Partial<Passwords> = {}): Passwords => ({
  ...NO_PASSWORDS,
  userPassword: 'new open',
  userConfirm: 'new open',
  ownerPassword: 'new owner',
  ownerConfirm: 'new owner',
  ...overrides,
});

const NONE: SecurityState = { protection: 'none', details: null, repaired: false };
const LOCKED: SecurityState = { protection: 'open-password', details: null, repaired: false };
const RESTRICTED: SecurityState = {
  protection: 'permissions-only',
  details: {
    method: 'aes-256',
    bits: 256,
    permissions: {
      printing: 'none',
      changing: 'none',
      copying: false,
      accessibility: true,
      flags: NOTHING,
    },
    restricted: true,
    ownerPasswordMatched: false,
  },
  repaired: false,
};

async function failureOf(promise: Promise<unknown>): Promise<ToolError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!isToolError(error)) throw new Error(`expected a ToolError, got ${String(error)}`);
  return error;
}

describe('which mode fits which file', () => {
  it('gives each mismatch its own message', () => {
    expect(modeProblem('protect', NONE)).toBeNull();
    expect(modeProblem('protect', LOCKED)?.message).toBe(s.alreadyHasPassword);
    expect(modeProblem('protect', RESTRICTED)?.message).toBe(s.alreadyRestricted);
    expect(modeProblem('unlock', NONE)?.message).toBe(s.notProtected);
    expect(modeProblem('unlock', LOCKED)).toBeNull();
    expect(modeProblem('unlock', RESTRICTED)).toBeNull();
    expect(modeProblem('change', NONE)?.message).toBe(s.noPasswordYet);
    expect(modeProblem('change', LOCKED)).toBeNull();
    expect(modeProblem('change', RESTRICTED)).toBeNull();
    expect(modeProblem('restrict', NONE)).toBeNull();
    expect(modeProblem('restrict', RESTRICTED)).toBeNull();
    expect(modeProblem('restrict', LOCKED)?.message).toBe(s.restrictHasPassword);
  });

  it('asks for the current password only for a file that needs one, and never to protect', () => {
    expect(needsCurrentPassword('unlock', LOCKED)).toBe(true);
    expect(needsCurrentPassword('change', LOCKED)).toBe(true);
    expect(needsCurrentPassword('unlock', RESTRICTED)).toBe(false);
    expect(needsCurrentPassword('change', RESTRICTED)).toBe(false);
    expect(needsCurrentPassword('protect', LOCKED)).toBe(false);
  });
});

describe('options', () => {
  it('shows the permission controls only where they apply', () => {
    expect(choosesPermissions(options())).toBe(false);
    expect(choosesPermissions(options({ limit: true }))).toBe(true);
    expect(choosesPermissions(options({ mode: 'restrict' }))).toBe(true);
    expect(choosesPermissions(options({ mode: 'change' }))).toBe(false);
    expect(choosesPermissions(options({ mode: 'change', keepPermissions: false }))).toBe(true);
    expect(choosesPermissions(options({ mode: 'unlock', limit: true }))).toBe(false);
  });

  it('builds the request each mode needs', () => {
    const strict = options({ printing: 'none', changing: 'none', copying: false });
    expect(requestFor('protect', strict)).toEqual({ openPassword: true, permissions: ALL });
    expect(requestFor('protect', { ...strict, limit: true })).toEqual({
      openPassword: true,
      permissions: NOTHING,
    });
    expect(requestFor('restrict', strict)).toEqual({ openPassword: false, permissions: NOTHING });
    expect(requestFor('change', strict, NOTHING)).toEqual({
      openPassword: true,
      permissions: NOTHING,
    });
    expect(requestFor('change', { ...strict, keepPermissions: false, copying: true })).toEqual({
      openPassword: true,
      permissions: { ...NOTHING, copying: true },
    });
    expect(requestFor('change', strict)).toEqual({ openPassword: true, permissions: ALL });
  });

  it('judges only typed fields until the person asks to run', () => {
    const empty = { ...NO_PASSWORDS };
    const problems = passwordProblems('protect', options(), empty);
    expect(problems.userPassword).toBeDefined();
    expect(visibleProblems(problems, empty, false)).toEqual({});
    expect(visibleProblems(problems, empty, true)).toEqual(problems);
    const half = typed({ userConfirm: 'new' });
    expect(visibleProblems(passwordProblems('protect', options(), half), half, false)).toEqual({
      userConfirm: expect.any(String),
    });
    expect(passwordProblems('unlock', options(), empty)).toEqual({});
  });

  it('needs an owner password when changing a password keeps restrictions', () => {
    const passwords = typed({ ownerPassword: '', ownerConfirm: '' });
    expect(passwordProblems('change', options({ mode: 'change' }), passwords, ALL)).toEqual({});
    expect(
      Object.keys(passwordProblems('change', options({ mode: 'change' }), passwords, NOTHING)),
    ).toEqual(['ownerPassword']);
  });
});

describe('running each mode', () => {
  const plain = encode(null);
  const locked = encode({ user: 'old open', owner: 'old owner', permissions: NOTHING });
  const restricted = encode({ user: '', owner: 'old owner', permissions: NOTHING });

  it('adds a password, writes once and checks the result', async () => {
    const log: string[] = [];
    const phases: Phase[] = [];
    const result = await runMode(plain, 'Board minutes.pdf', NONE, 'protect', options(), typed(), {
      engine: fakeEngine(log),
      onPhase: (phase) => phases.push(phase),
    });
    expect(result.name).toBe('Board minutes-protected.pdf');
    expect(decode(result.bytes)).toEqual({ user: 'new open', owner: 'new open', permissions: ALL });
    expect(log).toEqual(['encrypt:', 'check:', 'check:new open']);
    expect(phases).toEqual(['writing', 'verifying']);
  });

  it('adds a password with restrictions and a separate owner password', async () => {
    const result = await runMode(
      plain,
      'a.pdf',
      NONE,
      'protect',
      options({ limit: true, printing: 'low', changing: 'forms', copying: false }),
      typed(),
      { engine: fakeEngine() },
    );
    expect(decode(result.bytes)).toEqual({
      user: 'new open',
      owner: 'new owner',
      permissions: { ...NOTHING, printing: 'low', fillingForms: true },
    });
  });

  it('refuses to protect a file that already is', async () => {
    const error = await failureOf(
      runMode(locked, 'a.pdf', LOCKED, 'protect', options(), typed(), { engine: fakeEngine() }),
    );
    expect(error.message).toBe(s.alreadyHasPassword);
  });

  it('removes a password with the open or the owner password', async () => {
    for (const current of ['old open', 'old owner']) {
      const result = await runMode(
        locked,
        'report-protected.pdf',
        LOCKED,
        'unlock',
        options({ mode: 'unlock' }),
        { ...NO_PASSWORDS, current },
        { engine: fakeEngine() },
      );
      expect(result.name).toBe('report-unlocked.pdf');
      expect(decode(result.bytes)).toBeNull();
    }
  });

  it('asks for the current password before trying, and passes on a wrong one', async () => {
    const missing = await failureOf(
      runMode(locked, 'a.pdf', LOCKED, 'unlock', options({ mode: 'unlock' }), NO_PASSWORDS, {
        engine: fakeEngine(),
      }),
    );
    expect(missing.message).toBe(s.enterCurrentPassword);
    const wrong = await failureOf(
      runMode(
        locked,
        'a.pdf',
        LOCKED,
        'unlock',
        options({ mode: 'unlock' }),
        { ...NO_PASSWORDS, current: 'guess' },
        { engine: fakeEngine() },
      ),
    );
    expect(wrong.message).toBe('wrong password');
  });

  it('clears restrictions from a file that opens without a password, asking for none', async () => {
    const log: string[] = [];
    const result = await runMode(
      restricted,
      'a.pdf',
      RESTRICTED,
      'unlock',
      options({ mode: 'unlock' }),
      { ...NO_PASSWORDS, current: 'ignored' },
      { engine: fakeEngine(log) },
    );
    expect(decode(result.bytes)).toBeNull();
    expect(log[0]).toBe('decrypt:');
  });

  it('refuses to remove a password from a file that has none', async () => {
    const error = await failureOf(
      runMode(plain, 'a.pdf', NONE, 'unlock', options({ mode: 'unlock' }), NO_PASSWORDS, {
        engine: fakeEngine(),
      }),
    );
    expect(error.message).toBe(s.notProtected);
  });

  it('changes a password and keeps the permissions it read with the current one', async () => {
    const log: string[] = [];
    const result = await runMode(
      locked,
      'a.pdf',
      LOCKED,
      'change',
      options({ mode: 'change' }),
      typed({ current: 'old open' }),
      { engine: fakeEngine(log) },
    );
    expect(decode(result.bytes)).toEqual({
      user: 'new open',
      owner: 'new owner',
      permissions: NOTHING,
    });
    expect(result.name).toBe('a-password-changed.pdf');
    expect(log).toEqual([
      'check:',
      'check:old open',
      'encrypt:old open',
      'check:',
      'check:new open',
      'check:new owner',
      'check:old open',
    ]);
  });

  it('skips the old-password check when the old password was chosen again', async () => {
    const log: string[] = [];
    await runMode(
      locked,
      'a.pdf',
      LOCKED,
      'change',
      options({ mode: 'change' }),
      typed({ current: 'old open', userPassword: 'old open', userConfirm: 'old open' }),
      { engine: fakeEngine(log) },
    );
    expect(log.at(-1)).toBe('check:new owner');
  });

  it('refuses a changed file that the old password still opens', async () => {
    const engine = fakeEngine();
    const leaky: typeof engine = {
      write: engine.write,
      // An engine whose result still opened with anything given to it.
      check: async (input, password) =>
        password === 'old open' && decode(input)?.user === 'new open'
          ? engine.check(input, 'new open')
          : engine.check(input, password),
    };
    const error = await failureOf(
      runMode(
        locked,
        'a.pdf',
        LOCKED,
        'change',
        options({ mode: 'change' }),
        typed({ current: 'old open' }),
        {
          engine: leaky,
        },
      ),
    );
    expect(error.message).toBe(s.oldStillOpens);
  });

  it('changes a password with new permissions when asked', async () => {
    const result = await runMode(
      locked,
      'a.pdf',
      LOCKED,
      'change',
      options({ mode: 'change', keepPermissions: false }),
      typed({ current: 'old owner', ownerPassword: '', ownerConfirm: '' }),
      { engine: fakeEngine() },
    );
    expect(decode(result.bytes)).toEqual({ user: 'new open', owner: 'new open', permissions: ALL });
  });

  it('adds an open password to a restrictions-only file, keeping its restrictions', async () => {
    const result = await runMode(
      restricted,
      'a.pdf',
      RESTRICTED,
      'change',
      options({ mode: 'change' }),
      typed(),
      { engine: fakeEngine() },
    );
    expect(decode(result.bytes)).toEqual({
      user: 'new open',
      owner: 'new owner',
      permissions: NOTHING,
    });
  });

  it('refuses to change a password on a file that has none', async () => {
    const error = await failureOf(
      runMode(plain, 'a.pdf', NONE, 'change', options({ mode: 'change' }), typed(), {
        engine: fakeEngine(),
      }),
    );
    expect(error.message).toBe(s.noPasswordYet);
  });

  it('restricts without an open password', async () => {
    const result = await runMode(
      plain,
      'scan',
      NONE,
      'restrict',
      options({ mode: 'restrict', printing: 'none', changing: 'none', copying: false }),
      typed({ userPassword: '', userConfirm: '' }),
      { engine: fakeEngine() },
    );
    expect(result.name).toBe('scan-restricted.pdf');
    expect(decode(result.bytes)).toEqual({ user: '', owner: 'new owner', permissions: NOTHING });
  });

  it('refuses to restrict a file that needs a password, or to restrict nothing', async () => {
    const locks = await failureOf(
      runMode(locked, 'a.pdf', LOCKED, 'restrict', options({ mode: 'restrict' }), typed(), {
        engine: fakeEngine(),
      }),
    );
    expect(locks.message).toBe(s.restrictHasPassword);
    const nothing = await failureOf(
      runMode(plain, 'a.pdf', NONE, 'restrict', options({ mode: 'restrict' }), typed(), {
        engine: fakeEngine(),
      }),
    );
    expect(nothing.message).toBe('Choose at least one thing to restrict.');
  });

  it('refuses unconfirmed passwords before touching the file', async () => {
    const log: string[] = [];
    const error = await failureOf(
      runMode(plain, 'a.pdf', NONE, 'protect', options(), typed({ userConfirm: 'other' }), {
        engine: fakeEngine(log),
      }),
    );
    expect(error.message).toBe('The two passwords are not the same.');
    expect(log).toEqual([]);
  });
});
