import { createRequire } from 'node:module';
import path from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { isToolError, type ToolError } from '../errors';
import {
  check,
  checkResult,
  decrypt,
  encrypt,
  executeQpdf,
  INPUT_PATH,
  OUTPUT_PATH,
  progressOf,
  qpdfArgv,
  writeResult,
  type QpdfFactory,
  type QpdfJob,
  type QpdfReport,
  type QpdfRun,
} from './qpdf-jobs';
import { s } from '@/strings/vendor/qpdf';

/*
 * The jobs are run against the real engine: the same package the site serves
 * from /vendor/qpdf/, loaded the way Node loads it. What only a browser can
 * show (the worker, pdf.js reading the result) is in
 * e2e/dependencies/qpdf.check.ts.
 */
const require = createRequire(import.meta.url);
const packageDir = path.dirname(require.resolve('@neslinesli93/qpdf-wasm/package.json'));
const loadFactory = async () => require('@neslinesli93/qpdf-wasm') as QpdfFactory;
const wasmUrl = path.join(packageDir, 'dist', 'qpdf.wasm');

async function run(job: QpdfJob, input: Uint8Array, password?: string): Promise<QpdfRun> {
  return executeQpdf(
    { argv: qpdfArgv(job, password), input, readOutput: job.kind !== 'check', wasmUrl },
    loadFactory,
  );
}

async function write(
  job: Exclude<QpdfJob, { kind: 'check' }>,
  input: Uint8Array,
  password?: string,
): Promise<Uint8Array> {
  return writeResult(job, await run(job, input, password), password);
}

async function report(input: Uint8Array, password?: string): Promise<QpdfReport> {
  const job = check();
  return checkResult(job, await run(job, input, password), password);
}

async function failureOf(promise: Promise<unknown>): Promise<ToolError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!isToolError(error)) throw new Error(`expected a ToolError, got ${String(error)}`);
  return error;
}

let plain: Uint8Array;

beforeAll(async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([300, 200]).drawText('Quarterly figures', { x: 20, y: 100, size: 14, font });
  doc.addPage([300, 200]).drawText('Second page', { x: 20, y: 100, size: 14, font });
  plain = await doc.save();
});

describe('job arguments', () => {
  it('encrypts with AES-256, every permission written out, input and output fixed', () => {
    const job = encrypt({ userPassword: 'u', ownerPassword: 'o', bits: 256 });
    expect(qpdfArgv(job)).toEqual([
      '--progress',
      INPUT_PATH,
      '--encrypt',
      '--user-password=u',
      '--owner-password=o',
      '--bits=256',
      '--print=full',
      '--extract=y',
      '--modify-other=y',
      '--annotate=y',
      '--form=y',
      '--assemble=y',
      '--',
      OUTPUT_PATH,
    ]);
  });

  it('writes each permission that is withheld', () => {
    const job = encrypt({
      userPassword: '',
      ownerPassword: 'o',
      bits: 256,
      permissions: {
        printing: 'low',
        copying: false,
        editing: false,
        annotating: false,
        fillingForms: false,
        assembling: false,
      },
    });
    expect(qpdfArgv(job)).toEqual(
      expect.arrayContaining([
        '--user-password=',
        '--print=low',
        '--extract=n',
        '--modify-other=n',
        '--annotate=n',
        '--form=n',
        '--assemble=n',
      ]),
    );
  });

  it('opens a protected input with the password given beside the job', () => {
    const job = encrypt({ userPassword: 'new', ownerPassword: 'new-owner', bits: 256 });
    expect(qpdfArgv(job, 'old')[0]).toBe('--password=old');
    expect(qpdfArgv(check(), 'pw')).toEqual([
      '--password=pw',
      '--json',
      '--json-key=encrypt',
      INPUT_PATH,
    ]);
    expect(qpdfArgv(check())).toEqual(['--json', '--json-key=encrypt', INPUT_PATH]);
  });

  it("prefers a decrypt job's own password, and leaves an empty one out", () => {
    expect(qpdfArgv(decrypt({ password: 'mine' }), 'other')).toEqual([
      '--password=mine',
      '--progress',
      '--decrypt',
      INPUT_PATH,
      OUTPUT_PATH,
    ]);
    expect(qpdfArgv(decrypt({ password: '' }))).toEqual([
      '--progress',
      '--decrypt',
      INPUT_PATH,
      OUTPUT_PATH,
    ]);
  });

  it('keeps a password that looks like an option inside its own argument', () => {
    const tricky = '--decrypt @/etc/passwd -- "x"';
    const argv = qpdfArgv(encrypt({ userPassword: tricky, ownerPassword: tricky, bits: 256 }));
    expect(argv).toContain(`--user-password=${tricky}`);
    expect(argv.filter((arg) => arg === '--decrypt')).toEqual([]);
  });

  it('refuses an empty owner password, a password over 127 bytes and a NUL character', () => {
    expect(() => encrypt({ userPassword: 'u', ownerPassword: '', bits: 256 })).toThrow(
      s.ownerPasswordRequired,
    );
    expect(() => encrypt({ userPassword: 'é'.repeat(64), ownerPassword: 'o', bits: 256 })).toThrow(
      s.passwordTooLong,
    );
    // 127 bytes exactly is allowed.
    expect(() =>
      encrypt({ userPassword: 'x'.repeat(127), ownerPassword: 'o', bits: 256 }),
    ).not.toThrow();
    expect(() => decrypt({ password: 'a\u0000b' })).toThrow(s.passwordHasNul);
    expect(() => qpdfArgv(check(), 'x'.repeat(128))).toThrow(s.passwordTooLong);
    try {
      encrypt({ userPassword: 'é'.repeat(64), ownerPassword: 'o', bits: 256 });
    } catch (error) {
      expect((error as ToolError).detail).toBe(s.passwordTooLongDetail(128));
    }
  });

  it('refuses restrictions that the open password would also lift', () => {
    // qpdf accepts this and writes a file whose one password is the owner
    // password, so whoever can open it may do everything.
    expect(() =>
      encrypt({
        userPassword: 'same',
        ownerPassword: 'same',
        bits: 256,
        permissions: { printing: 'none' },
      }),
    ).toThrow(s.ownerPasswordSame);
    // With nothing withheld, one password for both only protects opening.
    expect(() => encrypt({ userPassword: 'same', ownerPassword: 'same', bits: 256 })).not.toThrow();
  });

  it('refuses a key length other than 256 bits', () => {
    expect(() =>
      encrypt({ userPassword: 'u', ownerPassword: 'o', bits: 128 as unknown as 256 }),
    ).toThrow(RangeError);
  });

  it('reads write progress and nothing else', () => {
    expect(progressOf('./this.program: /output.pdf: write progress: 0%')).toBe(0);
    expect(progressOf('./this.program: /output.pdf: write progress: 45%')).toBe(0.45);
    expect(progressOf('write progress: 100%')).toBe(1);
    expect(progressOf('checking /input.pdf')).toBeNull();
  });
});

describe('reading what qpdf said', () => {
  const failed = (run: Partial<QpdfRun>, job: QpdfJob = decrypt(), password?: string) => {
    const full = { code: 2, stdout: [], stderr: [], ...run };
    return () =>
      job.kind === 'check' ? checkResult(job, full, password) : writeResult(job, full, password);
  };

  it('tells a wrong password from a missing one', () => {
    const stderr = ['./this.program: /input.pdf: invalid password'];
    expect(failed({ stderr }, decrypt({ password: 'nope' }))).toThrow(s.wrongPassword);
    expect(failed({ stderr }, decrypt())).toThrow(s.passwordRequired);
    expect(failed({ stderr }, check(), 'nope')).toThrow(s.wrongPassword);
  });

  it('says the browser ran out of memory, whichever way the engine reports it', () => {
    for (const crash of [
      { stage: 'run' as const, message: 'RuntimeError: Aborted(OOM). Build with -sASSERTIONS' },
      { stage: 'start' as const, message: 'RangeError: Array buffer allocation failed' },
      { stage: 'run' as const, message: 'RangeError: Maximum call stack size exceeded' },
    ]) {
      expect(failed({ code: null, crash })).toThrow(s.outOfMemory);
    }
    expect(failed({ stderr: ['./this.program: std::bad_alloc'] })).toThrow(s.outOfMemory);
  });

  it('says the engine could not start when it did not load', () => {
    const crash = { stage: 'start' as const, message: 'TypeError: Failed to fetch' };
    expect(failed({ code: null, crash })).toThrow(s.startFailed);
  });

  it('calls a file it could not read damaged, with what qpdf said as the detail', () => {
    try {
      failed({ stderr: ["./this.program: /input.pdf: can't find startxref"] })();
      expect.unreachable();
    } catch (error) {
      expect((error as ToolError).message).toBe(s.damaged);
      expect((error as ToolError).detail).toBe(s.damagedDetail("can't find startxref"));
    }
  });

  it('treats a refused command line as a bug, not as something the person did', () => {
    const run = failed({
      stderr: ['./this.program: unrecognized argument --x', '', 'For help:', '  qpdf --help'],
    });
    expect(run).toThrow(/qpdf refused its arguments/);
    try {
      run();
    } catch (error) {
      expect(isToolError(error)).toBe(false);
    }
  });

  it('accepts exit code 3 (done, with warnings) and reports the warnings', () => {
    const output = new Uint8Array([1, 2, 3]);
    expect(writeResult(decrypt(), { code: 3, stdout: [], stderr: ['WARNING: x'], output })).toBe(
      output,
    );
    const json = JSON.stringify({ encrypt: { encrypted: false } });
    expect(checkResult(check(), { code: 3, stdout: [json], stderr: [] }).warnings).toBe(true);
  });

  it('rejects output that is not the report it asked for', () => {
    expect(() => checkResult(check(), { code: 0, stdout: ['not json'], stderr: [] })).toThrow(
      s.failed,
    );
    expect(() => checkResult(check(), { code: 0, stdout: ['{}'], stderr: [] })).toThrow(s.failed);
  });
});

describe('the engine', () => {
  const secretPermissions = { printing: 'none', copying: false } as const;

  it('encrypts with AES-256 and a user password, and reads the permissions back as set', async () => {
    const locked = await write(
      encrypt({
        userPassword: 'open sesame',
        ownerPassword: 'owner key',
        bits: 256,
        permissions: secretPermissions,
      }),
      plain,
    );
    await expect(PDFDocument.load(locked)).rejects.toThrow(/encrypted/i);

    expect(await report(locked)).toMatchObject({ encrypted: true, passwordRequired: true });
    const asReader = await report(locked, 'open sesame');
    expect(asReader).toEqual({
      encrypted: true,
      passwordRequired: false,
      ownerPasswordMatched: false,
      userPasswordMatched: true,
      bits: 256,
      method: 'AESv3',
      permissions: {
        printing: 'none',
        copying: false,
        editing: true,
        annotating: true,
        fillingForms: true,
        assembling: true,
      },
      warnings: false,
    });
    expect((await report(locked, 'owner key')).ownerPasswordMatched).toBe(true);

    const unlocked = await write(decrypt({ password: 'open sesame' }), locked);
    const reopened = await PDFDocument.load(unlocked);
    expect(reopened.getPageCount()).toBe(2);
    expect(reopened.getPage(0).getSize()).toEqual({ width: 300, height: 200 });
    expect((await report(unlocked)).encrypted).toBe(false);
  });

  it('opens with the owner password too, and decrypts a file anyone may open without one', async () => {
    const locked = await write(
      encrypt({ userPassword: 'u', ownerPassword: 'o', bits: 256 }),
      plain,
    );
    expect(
      (await PDFDocument.load(await write(decrypt({ password: 'o' }), locked))).getPageCount(),
    ).toBe(2);

    const restricted = await write(
      encrypt({ userPassword: '', ownerPassword: 'o', bits: 256, permissions: { editing: false } }),
      plain,
    );
    const asAnyone = await report(restricted);
    expect(asAnyone).toMatchObject({ encrypted: true, passwordRequired: false, bits: 256 });
    expect(asAnyone.permissions.editing).toBe(false);
    expect((await PDFDocument.load(await write(decrypt(), restricted))).getPageCount()).toBe(2);
  });

  it('gives the plain message for a wrong or missing password', async () => {
    const locked = await write(
      encrypt({ userPassword: 'right', ownerPassword: 'o', bits: 256 }),
      plain,
    );
    const wrong = await failureOf(write(decrypt({ password: 'wrong' }), locked));
    expect(wrong.message).toBe(s.wrongPassword);
    expect(wrong.detail).toBe(s.wrongPasswordDetail);
    expect((await failureOf(write(decrypt(), locked))).message).toBe(s.passwordRequired);
    expect((await failureOf(report(locked, 'wrong'))).message).toBe(s.wrongPassword);
    // Encrypting a protected file needs its current password.
    const again = encrypt({ userPassword: 'next', ownerPassword: 'next-owner', bits: 256 });
    expect((await failureOf(write(again, locked))).message).toBe(s.passwordRequired);
    const changed = await write(again, locked, 'o');
    expect((await report(changed, 'next')).userPasswordMatched).toBe(true);
    expect((await failureOf(report(changed, 'right'))).message).toBe(s.wrongPassword);
  });

  it('keeps passwords with accents, symbols and option-like text exact', async () => {
    for (const password of ['pässwörd €', '--decrypt @/etc/passwd -- "x"', 'x'.repeat(127)]) {
      const locked = await write(
        encrypt({ userPassword: password, ownerPassword: 'owner', bits: 256 }),
        plain,
      );
      expect((await report(locked, password)).userPasswordMatched).toBe(true);
      expect((await failureOf(report(locked, password.slice(0, -1)))).message).toBe(
        s.wrongPassword,
      );
    }
  });

  it('uses fresh random keys every time', async () => {
    const job = encrypt({ userPassword: 'u', ownerPassword: 'o', bits: 256 });
    const first = await write(job, plain);
    const second = await write(job, plain);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
  });

  it('reports progress while it writes', async () => {
    const fractions: number[] = [];
    const job = encrypt({ userPassword: 'u', ownerPassword: 'o', bits: 256 });
    await executeQpdf(
      { argv: qpdfArgv(job), input: plain, readOutput: true, wasmUrl },
      loadFactory,
      (fraction) => fractions.push(fraction),
    );
    expect(fractions.at(-1)).toBe(1);
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
  });

  it('reports an unencrypted file as such, with every permission', async () => {
    expect(await report(plain)).toMatchObject({
      encrypted: false,
      passwordRequired: false,
      bits: 0,
      method: 'none',
      permissions: { printing: 'full', copying: true, editing: true },
    });
  });

  it('calls junk, an empty file and a truncated PDF damaged', async () => {
    for (const input of [
      new TextEncoder().encode('this is not a PDF'),
      new Uint8Array(0),
      plain.slice(0, Math.floor(plain.length / 3)),
    ]) {
      expect((await failureOf(write(decrypt(), input))).message).toBe(s.damaged);
      expect((await failureOf(report(input))).message).toBe(s.damaged);
    }
  });

  it('reads a Blob as well as bytes, and gives the console back afterwards', async () => {
    const { log: before } = console;
    const job = check();
    const result = await executeQpdf(
      {
        argv: qpdfArgv(job),
        input: new Blob([plain as Uint8Array<ArrayBuffer>]),
        readOutput: false,
        wasmUrl,
      },
      loadFactory,
    );
    expect(checkResult(job, result).encrypted).toBe(false);
    expect(console).toHaveProperty('log', before);
  });

  it('describes an engine that fails to load instead of throwing', async () => {
    const result = await executeQpdf(
      { argv: qpdfArgv(check()), input: plain, readOutput: false, wasmUrl },
      () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    );
    expect(result.crash).toEqual({
      stage: 'start',
      message: 'TypeError: Failed to fetch dynamically imported module',
    });
    expect(() => checkResult(check(), result)).toThrow(s.startFailed);
  });
});
