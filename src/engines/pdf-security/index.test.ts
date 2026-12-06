import { PDFDocument, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { isAbortError, isToolError, type ToolError } from '@/lib/errors';
import { check, checkResult, type QpdfRun } from '@/lib/vendor/qpdf-jobs';
import { captured } from './captured.test-helpers';
import {
  ALLOW_EVERYTHING,
  CHANGING_LEVELS,
  applyEncryption,
  changingLevelOf,
  checkNewPasswords,
  encryptionJob,
  inspectSecurity,
  passwordStrength,
  preparePassword,
  readSecurityState,
  removeEncryption,
  restrictsAnything,
  samePermissions,
  securedFileName,
  toQpdfPermissions,
  verifyEncryption,
  type NewPasswords,
  type QpdfPermissions,
} from './index';
import { jobLog, nodeEngine } from './node-engine.test-helpers';
import { s } from './strings';

/** The engine helper's own messages (src/strings/vendor/qpdf.ts), as a person reads them. */
const qpdfStrings = {
  wrongPassword: 'That password does not open this PDF.',
  passwordRequired: 'This PDF needs a password to open.',
  damaged: 'This file could not be read as a PDF.',
};

const engine = nodeEngine;

/** The report a tool's check gets for a captured run. */
const reportOf = (run: QpdfRun, password?: string) => checkResult(check(), run, password);

async function failureOf(promise: Promise<unknown> | (() => unknown)): Promise<ToolError> {
  const settled = typeof promise === 'function' ? Promise.resolve().then(promise) : promise;
  const error = await settled.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!isToolError(error)) throw new Error(`expected a ToolError, got ${String(error)}`);
  return error;
}

const passwords = (overrides: Partial<NewPasswords> = {}): NewPasswords => ({
  userPassword: 'open sesame',
  userConfirm: 'open sesame',
  ownerPassword: 'owner key',
  ownerConfirm: 'owner key',
  ...overrides,
});

const NOTHING: QpdfPermissions = {
  printing: 'none',
  copying: false,
  editing: false,
  annotating: false,
  fillingForms: false,
  assembling: false,
};

describe('permissions', () => {
  it('maps each changing level to qpdf’s four change flags', () => {
    expect(toQpdfPermissions({ printing: 'low', changing: 'comments', copying: false })).toEqual({
      printing: 'low',
      copying: false,
      editing: false,
      annotating: true,
      fillingForms: true,
      assembling: false,
    });
    expect(toQpdfPermissions({ printing: 'none', changing: 'none', copying: false })).toEqual(
      NOTHING,
    );
    expect(toQpdfPermissions(ALLOW_EVERYTHING)).toEqual({
      printing: 'full',
      copying: true,
      editing: true,
      annotating: true,
      fillingForms: true,
      assembling: true,
    });
  });

  it('reads every level back from its own flags', () => {
    for (const changing of CHANGING_LEVELS) {
      const flags = toQpdfPermissions({ printing: 'full', changing, copying: true });
      expect(changingLevelOf(flags)).toBe(changing);
    }
  });

  it('calls a mix no level matches custom', () => {
    const flags = { ...NOTHING, editing: true };
    expect(changingLevelOf(flags)).toBe('custom');
    expect(changingLevelOf({ ...NOTHING, fillingForms: true, assembling: true })).toBe('custom');
  });

  it('knows whether anything is restricted, and compares flag sets', () => {
    expect(restrictsAnything(toQpdfPermissions(ALLOW_EVERYTHING))).toBe(false);
    expect(restrictsAnything({ ...toQpdfPermissions(ALLOW_EVERYTHING), printing: 'low' })).toBe(
      true,
    );
    expect(restrictsAnything({ ...toQpdfPermissions(ALLOW_EVERYTHING), copying: false })).toBe(
      true,
    );
    expect(samePermissions(NOTHING, { ...NOTHING })).toBe(true);
    expect(samePermissions(NOTHING, { ...NOTHING, assembling: true })).toBe(false);
  });
});

describe('reading a file’s state from captured engine output', () => {
  it('reads a plain file as not protected', () => {
    const state = readSecurityState(reportOf(captured.plain));
    expect(state).toEqual({ protection: 'none', details: null, repaired: false });
  });

  it('reads a file that needs a password, with nothing more known without it', () => {
    const state = readSecurityState(reportOf(captured.needsPassword));
    expect(state).toEqual({ protection: 'open-password', details: null, repaired: false });
  });

  it('reads the details of a password file opened with its open password', () => {
    const state = readSecurityState(
      reportOf(captured.needsPassword),
      reportOf(captured.openPasswordAsUser, 'user pw'),
    );
    expect(state.protection).toBe('open-password');
    expect(state.details).toEqual({
      method: 'aes-256',
      bits: 256,
      permissions: {
        printing: 'low',
        changing: 'custom',
        copying: false,
        accessibility: true,
        flags: {
          printing: 'low',
          copying: false,
          editing: false,
          annotating: false,
          fillingForms: true,
          assembling: true,
        },
      },
      restricted: true,
      ownerPasswordMatched: false,
    });
  });

  it('says when the password given was the owner password', () => {
    const state = readSecurityState(
      reportOf(captured.needsPassword),
      reportOf(captured.openPasswordAsOwner, 'owner pw'),
    );
    expect(state.details?.ownerPasswordMatched).toBe(true);
    expect(state.details?.permissions.flags.printing).toBe('low');
  });

  it('reads a file that opens without a password but restricts everything', () => {
    const state = readSecurityState(reportOf(captured.permissionsOnly));
    expect(state.protection).toBe('permissions-only');
    expect(state.details?.method).toBe('aes-256');
    expect(state.details?.permissions).toMatchObject({
      printing: 'none',
      changing: 'none',
      copying: false,
      accessibility: true,
    });
    expect(state.details?.restricted).toBe(true);
  });

  it('names older ciphers', () => {
    const aes128 = readSecurityState(
      reportOf(captured.needsPassword),
      reportOf(captured.aes128AsUser, 'u'),
    );
    expect(aes128.details).toMatchObject({ method: 'aes-128', bits: 128 });
    expect(aes128.details?.permissions).toMatchObject({
      printing: 'none',
      changing: 'all',
      copying: true,
    });

    const rc4 = readSecurityState(reportOf(captured.rc4PermissionsOnly));
    expect(rc4.protection).toBe('permissions-only');
    expect(rc4.details).toMatchObject({ method: 'rc4', bits: 128 });
    expect(rc4.details?.permissions.changing).toBe('custom');
    expect(rc4.details?.permissions.flags.editing).toBe(false);
  });

  it('reads a file whose two passwords are the same as fully open to its reader', () => {
    const state = readSecurityState(
      reportOf(captured.needsPassword),
      reportOf(captured.samePasswordBoth, 'same'),
    );
    expect(state.details?.ownerPasswordMatched).toBe(true);
  });

  it('ignores a password report that did not open the file', () => {
    const state = readSecurityState(
      reportOf(captured.needsPassword),
      reportOf(captured.needsPassword),
    );
    expect(state.details).toBeNull();
  });

  it('marks a repaired file', () => {
    const state = readSecurityState(reportOf({ ...captured.plain, code: 3 }));
    expect(state.repaired).toBe(true);
  });

  it('turns a file that is not a PDF into the engine’s damaged-file message', async () => {
    const error = await failureOf(() => reportOf(captured.notAPdf));
    expect(error.message).toBe(qpdfStrings.damaged);
  });
});

describe('password strength', () => {
  it.each([
    ['', 'empty', 0],
    ['abc', 'weak', 3],
    ['1234567', 'weak', 7],
    ['correct1', 'fair', 8],
    ['correct hors', 'strong', 12],
    ['aaaaaaaaaaaaaaaaaaaa', 'weak', 20],
    ['🔒🔒🔒🔒🔒🔒🔒🔑', 'fair', 8],
    ['👨‍👩‍👧‍👦', 'weak', 1],
    ['Пароль-ñandú-über', 'strong', 17],
  ] as const)('%j is %s at %i characters', (password, level, characters) => {
    expect(passwordStrength(password)).toEqual({ level, characters });
  });

  it('counts a very long password without trouble', () => {
    expect(passwordStrength('x1'.repeat(50_000)).level).toBe('strong');
  });
});

describe('checking new passwords', () => {
  const open = { openPassword: true, permissions: toQpdfPermissions(ALLOW_EVERYTHING) };
  const restricted = { openPassword: true, permissions: NOTHING };
  const restrictOnly = { openPassword: false, permissions: NOTHING };

  it('accepts a confirmed open password with nothing restricted, and ignores the owner fields', () => {
    expect(checkNewPasswords(passwords({ ownerPassword: '', ownerConfirm: '' }), open)).toEqual({});
  });

  it('asks for a password, its confirmation, and a matching one', () => {
    expect(checkNewPasswords(passwords({ userPassword: '', userConfirm: '' }), open)).toEqual({
      userPassword: s.enterPassword,
    });
    expect(checkNewPasswords(passwords({ userConfirm: '' }), open)).toEqual({
      userConfirm: s.confirmPassword,
    });
    expect(checkNewPasswords(passwords({ userConfirm: 'open Sesame' }), open)).toEqual({
      userConfirm: s.confirmMismatch,
    });
  });

  it('needs a separate, confirmed owner password once anything is restricted', () => {
    expect(checkNewPasswords(passwords(), restricted)).toEqual({});
    expect(checkNewPasswords(passwords({ ownerPassword: '' }), restricted)).toEqual({
      ownerPassword: s.enterOwnerPassword,
    });
    expect(
      checkNewPasswords(passwords({ ownerPassword: 'open sesame' }), restricted).ownerPassword,
    ).toBe(s.ownerSameAsOpen);
    expect(checkNewPasswords(passwords({ ownerConfirm: 'owner' }), restricted)).toEqual({
      ownerConfirm: s.confirmMismatch,
    });
  });

  it('treats passwords that are the same once normalised as the same', () => {
    const problems = checkNewPasswords(
      passwords({ userPassword: 'ﬁle', userConfirm: 'ﬁle', ownerPassword: 'file' }),
      restricted,
    );
    expect(problems.ownerPassword).toBe(s.ownerSameAsOpen);
  });

  it('ignores the open password when the file is to open without one', () => {
    expect(
      checkNewPasswords(passwords({ userPassword: '', userConfirm: 'x' }), restrictOnly),
    ).toEqual({});
  });

  it('measures length in UTF-8 bytes: 127 fit, 128 do not', () => {
    const fits = 'a'.repeat(127);
    expect(checkNewPasswords(passwords({ userPassword: fits, userConfirm: fits }), open)).toEqual(
      {},
    );
    const accented = 'é'.repeat(64);
    expect(
      checkNewPasswords(passwords({ userPassword: accented, userConfirm: accented }), open),
    ).toEqual({ userPassword: s.tooLong(128) });
    const emoji = '🔑'.repeat(32);
    expect(
      checkNewPasswords(passwords({ ownerPassword: emoji, ownerConfirm: emoji }), restricted),
    ).toEqual({ ownerPassword: s.tooLong(128) });
  });

  it('refuses a NUL character', () => {
    expect(
      checkNewPasswords(passwords({ userPassword: 'a\u0000b', userConfirm: 'a\u0000b' }), open),
    ).toEqual({ userPassword: s.hasNul });
  });
});

describe('building the job', () => {
  it('uses the open password as the owner password when nothing is restricted', () => {
    const job = encryptionJob(passwords({ ownerPassword: '' }), {
      openPassword: true,
      permissions: toQpdfPermissions(ALLOW_EVERYTHING),
    });
    expect(job).toMatchObject({
      kind: 'encrypt',
      userPassword: 'open sesame',
      ownerPassword: 'open sesame',
      bits: 256,
    });
  });

  it('keeps a separate owner password and the chosen flags when something is restricted', () => {
    const job = encryptionJob(passwords(), { openPassword: true, permissions: NOTHING });
    expect(job.ownerPassword).toBe('owner key');
    expect(job.permissions).toEqual(NOTHING);
  });

  it('writes an empty open password for a restrictions-only file', () => {
    const job = encryptionJob(passwords(), { openPassword: false, permissions: NOTHING });
    expect(job.userPassword).toBe('');
    expect(job.ownerPassword).toBe('owner key');
  });

  it('normalises new passwords to NFKC, as PDF readers do', () => {
    expect(preparePassword('ﬁ½')).toBe('fi1⁄2');
    const decomposed = 'Café';
    const job = encryptionJob(passwords({ userPassword: decomposed, userConfirm: decomposed }), {
      openPassword: true,
      permissions: toQpdfPermissions(ALLOW_EVERYTHING),
    });
    expect(job.userPassword).toBe('Café');
  });

  it('refuses a restrictions-only file that restricts nothing', async () => {
    const error = await failureOf(() =>
      encryptionJob(passwords(), {
        openPassword: false,
        permissions: toQpdfPermissions(ALLOW_EVERYTHING),
      }),
    );
    expect(error.message).toBe(s.nothingRestricted);
    expect(error.detail).toBe(s.nothingRestrictedDetail);
  });

  it('throws the first problem, with the reason for an owner password', async () => {
    const mismatch = await failureOf(() =>
      encryptionJob(passwords({ userConfirm: 'nope' }), {
        openPassword: true,
        permissions: NOTHING,
      }),
    );
    expect(mismatch.message).toBe(s.confirmMismatch);
    expect(mismatch.detail).toBeUndefined();
    const owner = await failureOf(() =>
      encryptionJob(passwords({ ownerPassword: '' }), {
        openPassword: false,
        permissions: NOTHING,
      }),
    );
    expect(owner.message).toBe(s.enterOwnerPassword);
    expect(owner.detail).toBe(s.ownerNeededDetail);
  });
});

describe('output names', () => {
  it.each([
    ['report.pdf', 'protected', 'report-protected.pdf'],
    ['Q3 figures.PDF', 'unlocked', 'Q3 figures-unlocked.pdf'],
    ['scan', 'restricted', 'scan-restricted.pdf'],
    ['report-protected.pdf', 'unlocked', 'report-unlocked.pdf'],
    ['report-Password-Changed.pdf', 'password-changed', 'report-password-changed.pdf'],
    ['-protected.pdf', 'unlocked', '-protected-unlocked.pdf'],
    ['.pdf', 'protected', 'document-protected.pdf'],
    ['', 'unlocked', 'document-unlocked.pdf'],
    ['отчёт 📄.pdf', 'protected', 'отчёт 📄-protected.pdf'],
    ['archive.tar.pdf', 'restricted', 'archive.tar-restricted.pdf'],
  ] as const)('%j after %s is %j', (name, action, expected) => {
    expect(securedFileName(name, action)).toBe(expected);
  });
});

describe('with the real engine', () => {
  let plain: Uint8Array;

  beforeAll(async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([300, 200]).drawText('Board minutes', { x: 20, y: 100, size: 14, font });
    doc.addPage([300, 200]).drawText('Page two', { x: 20, y: 100, size: 14, font });
    plain = await doc.save();
  });

  const protect = (input: Uint8Array, request = { openPassword: true, permissions: NOTHING }) =>
    applyEncryption(input, encryptionJob(passwords(), request), { engine });

  it('reads a plain file as not protected', async () => {
    expect(await inspectSecurity(plain, { engine })).toEqual({
      protection: 'none',
      details: null,
      repaired: false,
    });
  });

  it('protects a file, checks it in three reads, and the result reads back as asked', async () => {
    jobLog.length = 0;
    const permissions = toQpdfPermissions({ printing: 'low', changing: 'forms', copying: false });
    const locked = await protect(plain, { openPassword: true, permissions });
    expect(jobLog.map((job) => job.kind)).toEqual(['encrypt', 'check', 'check', 'check']);
    expect(await inspectSecurity(locked, { engine })).toEqual({
      protection: 'open-password',
      details: null,
      repaired: false,
    });
    const state = await inspectSecurity(locked, { engine, password: 'open sesame' });
    expect(state.details).toMatchObject({
      method: 'aes-256',
      bits: 256,
      restricted: true,
      ownerPasswordMatched: false,
    });
    expect(state.details?.permissions).toMatchObject({
      printing: 'low',
      changing: 'forms',
      copying: false,
    });
    const asOwner = await inspectSecurity(locked, { engine, password: 'owner key' });
    expect(asOwner.details?.ownerPasswordMatched).toBe(true);
  });

  it('protects with a Unicode password that opens the file again', async () => {
    const word = 'Пароль 🔑 ñandú';
    const job = encryptionJob(passwords({ userPassword: word, userConfirm: word }), {
      openPassword: true,
      permissions: toQpdfPermissions(ALLOW_EVERYTHING),
    });
    const locked = await applyEncryption(plain, job, { engine });
    const state = await inspectSecurity(locked, { engine, password: word });
    expect(state.details?.ownerPasswordMatched).toBe(true);
    expect(state.details?.restricted).toBe(false);
  });

  it('opens a file protected with a normalised password when the same keystrokes are typed again', async () => {
    // Full-width characters, as a Japanese or Chinese input method types them, are stored as
    // their NFKC form; typing them again the same way must still open, unlock and change it.
    const typedAs = 'ｐａｓｓ１２３４';
    const locked = await applyEncryption(
      plain,
      encryptionJob(passwords({ userPassword: typedAs, userConfirm: typedAs }), {
        openPassword: true,
        permissions: NOTHING,
      }),
      { engine },
    );
    const state = await inspectSecurity(locked, { engine, password: typedAs });
    expect(state.details?.permissions.flags).toEqual(NOTHING);
    const unlocked = await removeEncryption(locked, { engine, password: typedAs });
    expect((await inspectSecurity(unlocked, { engine })).protection).toBe('none');
    const job = encryptionJob(passwords(), { openPassword: true, permissions: NOTHING });
    const changed = await applyEncryption(locked, job, { engine, currentPassword: typedAs });
    expect((await inspectSecurity(changed, { engine, password: 'open sesame' })).details).not.toBe(
      null,
    );
    expect(
      (await failureOf(removeEncryption(locked, { engine, password: 'pass1235' }))).message,
    ).toBe(qpdfStrings.wrongPassword);
  });

  it('restricts without an open password', async () => {
    const restricted = await protect(plain, { openPassword: false, permissions: NOTHING });
    const state = await inspectSecurity(restricted, { engine });
    expect(state.protection).toBe('permissions-only');
    expect(state.details?.permissions).toMatchObject({ printing: 'none', changing: 'none' });
  });

  it('changes a password: the new one opens the file, the old one no longer does', async () => {
    const locked = await protect(plain);
    const job = encryptionJob(
      passwords({
        userPassword: 'brand new',
        userConfirm: 'brand new',
        ownerPassword: 'new owner',
        ownerConfirm: 'new owner',
      }),
      { openPassword: true, permissions: NOTHING },
    );
    const changed = await applyEncryption(locked, job, { engine, currentPassword: 'open sesame' });
    const state = await inspectSecurity(changed, { engine, password: 'brand new' });
    expect(state.details?.permissions.flags).toEqual(NOTHING);
    const old = await failureOf(inspectSecurity(changed, { engine, password: 'open sesame' }));
    expect(old.message).toBe(qpdfStrings.wrongPassword);
  });

  it('refuses to change without the current password, and with a wrong one', async () => {
    const locked = await protect(plain);
    const job = encryptionJob(passwords(), { openPassword: true, permissions: NOTHING });
    expect((await failureOf(applyEncryption(locked, job, { engine }))).message).toBe(
      qpdfStrings.passwordRequired,
    );
    expect(
      (await failureOf(applyEncryption(locked, job, { engine, currentPassword: 'guess' }))).message,
    ).toBe(qpdfStrings.wrongPassword);
  });

  it('unlocks with the open password or the owner password', async () => {
    const locked = await protect(plain);
    for (const password of ['open sesame', 'owner key']) {
      const unlocked = await removeEncryption(locked, { engine, password });
      expect((await inspectSecurity(unlocked, { engine })).protection).toBe('none');
      expect((await PDFDocument.load(unlocked)).getPageCount()).toBe(2);
    }
  });

  it('clears a restrictions-only file without any password', async () => {
    const restricted = await protect(plain, { openPassword: false, permissions: NOTHING });
    const unlocked = await removeEncryption(restricted, { engine });
    expect((await inspectSecurity(unlocked, { engine })).protection).toBe('none');
  });

  it('says plainly when the password is missing or wrong', async () => {
    const locked = await protect(plain);
    expect((await failureOf(removeEncryption(locked, { engine }))).message).toBe(
      qpdfStrings.passwordRequired,
    );
    expect((await failureOf(removeEncryption(locked, { engine, password: 'nope' }))).message).toBe(
      qpdfStrings.wrongPassword,
    );
    expect((await failureOf(inspectSecurity(locked, { engine, password: 'nope' }))).message).toBe(
      qpdfStrings.wrongPassword,
    );
  });

  it('says plainly when the file is not a PDF', async () => {
    const junk = new TextEncoder().encode('%PDF-1.7 this is not really a PDF');
    expect((await failureOf(inspectSecurity(junk, { engine }))).message).toBe(qpdfStrings.damaged);
    const empty = new Uint8Array(0);
    expect((await failureOf(inspectSecurity(empty, { engine }))).message).toBe(qpdfStrings.damaged);
  });

  it('round-trips a password of exactly 127 bytes of multi-byte characters', async () => {
    const word = `${'ж'.repeat(63)}!`;
    expect(new TextEncoder().encode(word).length).toBe(127);
    const job = encryptionJob(passwords({ userPassword: word, userConfirm: word }), {
      openPassword: true,
      permissions: NOTHING,
    });
    const locked = await applyEncryption(plain, job, { engine });
    const unlocked = await removeEncryption(locked, { engine, password: word });
    expect((await inspectSecurity(unlocked, { engine })).protection).toBe('none');
  });

  it('refuses a result that is not what the job asked for', async () => {
    const job = encryptionJob(passwords(), { openPassword: true, permissions: NOTHING });
    const notEncrypted = await failureOf(verifyEncryption(plain, job, { engine }));
    expect(notEncrypted.message).toBe(s.checkFailed);
    expect(notEncrypted.detail).toBe(s.checkCipher);

    const locked = await applyEncryption(plain, job, { engine });
    const otherPermissions = { ...job, permissions: { ...NOTHING, copying: true } };
    expect((await failureOf(verifyEncryption(locked, otherPermissions, { engine }))).detail).toBe(
      s.checkPermissions,
    );
    const otherOpen = { ...job, userPassword: 'something else' };
    expect((await failureOf(verifyEncryption(locked, otherOpen, { engine }))).detail).toBe(
      s.checkNoPassword,
    );
    const otherOwner = { ...job, ownerPassword: 'not the owner' };
    expect((await failureOf(verifyEncryption(locked, otherOwner, { engine }))).detail).toBe(
      s.checkOwner,
    );

    const restricted = await protect(plain, { openPassword: false, permissions: NOTHING });
    const expectsPassword = await failureOf(verifyEncryption(restricted, job, { engine }));
    expect(expectsPassword.detail).toBe(s.checkStillOpens);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await inspectSecurity(plain, { engine, signal: controller.signal }).catch(
      (caught: unknown) => caught,
    );
    expect(isAbortError(error)).toBe(true);
  });
});
