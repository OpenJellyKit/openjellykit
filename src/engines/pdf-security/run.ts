import { isAbortError, isToolError, ToolError } from '@/lib/errors';
import {
  check,
  decrypt,
  runQpdf,
  type QpdfEncryptJob,
  type QpdfReport,
  type QpdfWriteJob,
} from '@/lib/vendor/qpdf';
import { preparePassword } from './passwords';
import { samePermissions } from './permissions';
import { readSecurityState, type SecurityState } from './state';
import { s } from './strings';

type Input = Blob | Uint8Array;

/**
 * The two things this engine asks of qpdf. The default runs the site's
 * self-hosted engine in a worker; tests pass one that runs it in Node.
 */
export type SecurityEngine = {
  check(input: Input, password: string | undefined, signal?: AbortSignal): Promise<QpdfReport>;
  write(
    job: QpdfWriteJob,
    input: Input,
    password: string | undefined,
    signal?: AbortSignal,
    onProgress?: (fraction: number) => void,
  ): Promise<Uint8Array>;
};

export const qpdfEngine: SecurityEngine = {
  check: (input, password, signal) => runQpdf({ args: check(), input, password, signal }),
  write: (job, input, password, signal, onProgress) =>
    runQpdf({ args: job, input, password, signal, onProgress }),
};

export type RunOptions = {
  signal?: AbortSignal;
  /** 0 to 1, as the new file is written. */
  onProgress?: (fraction: number) => void;
  engine?: SecurityEngine;
};

/**
 * Reads a PDF's protection. Without a password it says whether the file needs
 * one; with the password of a file that needs one it also reads the details,
 * and a wrong password is the engine's own "That password does not open this
 * PDF." A password given for a file that needs none is not used.
 */
export async function inspectSecurity(
  input: Input,
  options: { password?: string } & Omit<RunOptions, 'onProgress'> = {},
): Promise<SecurityState> {
  const { password, signal, engine = qpdfEngine } = options;
  const opened = await engine.check(input, undefined, signal);
  if (!opened.passwordRequired || !password) return readSecurityState(opened);
  const typed = await openingForm(engine, input, password, signal);
  return readSecurityState(opened, typed.report ?? (await engine.check(input, password, signal)));
}

/**
 * The form of a typed password that opens a file. New passwords are written
 * in NFKC (`preparePassword`) but qpdf compares bytes, so a password with
 * characters NFKC changes (full-width letters from an input method,
 * ligatures) is tried as typed, then prepared: the same keystrokes then open
 * a file made here and one made elsewhere. Any other password runs nothing
 * extra; its `report` is left out.
 */
async function openingForm(
  engine: SecurityEngine,
  input: Input,
  password: string,
  signal?: AbortSignal,
): Promise<{ password: string; report?: QpdfReport }> {
  const prepared = preparePassword(password);
  if (prepared === password) return { password };
  try {
    return { password, report: await engine.check(input, password, signal) };
  } catch (error) {
    if (isAbortError(error) || !isToolError(error)) throw error;
    try {
      return { password: prepared, report: await engine.check(input, prepared, signal) };
    } catch (second) {
      if (isAbortError(second) || !isToolError(second)) throw second;
      throw error;
    }
  }
}

function notAsAsked(detail: string): never {
  throw new ToolError(s.checkFailed, { detail });
}

/** A check that must open the file: a refusal means the result is wrong, not the input. */
async function checkOpens(
  engine: SecurityEngine,
  output: Uint8Array,
  password: string,
  failure: string,
  signal?: AbortSignal,
): Promise<QpdfReport> {
  try {
    return await engine.check(output, password, signal);
  } catch (error) {
    if (isAbortError(error) || !isToolError(error)) throw error;
    return notAsAsked(failure);
  }
}

/**
 * Opens a newly encrypted file again and confirms it is what the job asked
 * for: it needs the open password (or opens without one when there is none),
 * that password and the owner password are accepted, the cipher is AES-256
 * and a reader gets exactly the permissions chosen.
 */
export async function verifyEncryption(
  output: Uint8Array,
  job: QpdfEncryptJob,
  options: Omit<RunOptions, 'onProgress'> = {},
): Promise<void> {
  const { signal, engine = qpdfEngine } = options;
  const opened = await engine.check(output, undefined, signal);
  if (!opened.encrypted) notAsAsked(s.checkCipher);
  if (job.userPassword !== '' && !opened.passwordRequired) notAsAsked(s.checkStillOpens);
  const reader =
    job.userPassword === ''
      ? opened
      : await checkOpens(engine, output, job.userPassword, s.checkNoPassword, signal);
  if (reader.passwordRequired || !reader.userPasswordMatched) notAsAsked(s.checkNoPassword);
  if (reader.method !== 'AESv3' || reader.bits !== 256) notAsAsked(s.checkCipher);
  if (!samePermissions(reader.permissions, job.permissions)) notAsAsked(s.checkPermissions);
  const owner =
    job.ownerPassword === job.userPassword
      ? reader
      : await checkOpens(engine, output, job.ownerPassword, s.checkOwner, signal);
  if (!owner.ownerPasswordMatched) notAsAsked(s.checkOwner);
}

/**
 * Encrypts with AES-256 and confirms the result before returning it.
 * `currentPassword` opens an input that already needs one.
 */
export async function applyEncryption(
  input: Input,
  job: QpdfEncryptJob,
  options: RunOptions & { currentPassword?: string } = {},
): Promise<Uint8Array> {
  const { currentPassword, signal, onProgress, engine = qpdfEngine } = options;
  const opening = currentPassword
    ? (await openingForm(engine, input, currentPassword, signal)).password
    : undefined;
  const output = await engine.write(job, input, opening, signal, onProgress);
  await verifyEncryption(output, job, { signal, engine });
  return output;
}

/**
 * Removes encryption and confirms the result is no longer encrypted. A file
 * that opens without a password (permissions only) needs none: it can already
 * be read, so its key is in the file for any reader to use.
 */
export async function removeEncryption(
  input: Input,
  options: RunOptions & { password?: string } = {},
): Promise<Uint8Array> {
  const { password, signal, onProgress, engine = qpdfEngine } = options;
  const opening = password
    ? (await openingForm(engine, input, password, signal)).password
    : undefined;
  const job = decrypt({ password: opening });
  const output = await engine.write(job, input, undefined, signal, onProgress);
  const report = await engine.check(output, undefined, signal);
  if (report.encrypted) notAsAsked(s.checkStillEncrypted);
  return output;
}
