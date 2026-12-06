import {
  ALLOW_EVERYTHING,
  applyEncryption,
  checkNewPasswords,
  encryptionJob,
  inspectSecurity,
  preparePassword,
  qpdfEngine,
  removeEncryption,
  securedFileName,
  toQpdfPermissions,
  type EncryptionRequest,
  type NewPasswords,
  type PasswordProblems,
  type QpdfPermissions,
  type SecurityAction,
  type SecurityEngine,
  type SecurityState,
} from '@/engines/pdf-security';
import { isAbortError, isToolError, ToolError } from '@/lib/errors';
import { choosesPermissions, type Mode, type Options } from './options';
import { s } from './strings';

/** Why a mode cannot run on a file in this state, or null when it can. */
export function modeProblem(mode: Mode, state: SecurityState): ToolError | null {
  const { protection } = state;
  switch (mode) {
    case 'protect':
      if (protection === 'open-password') {
        return new ToolError(s.alreadyHasPassword, { detail: s.alreadyHasPasswordDetail });
      }
      if (protection === 'permissions-only') {
        return new ToolError(s.alreadyRestricted, { detail: s.alreadyRestrictedDetail });
      }
      return null;
    case 'unlock':
      return protection === 'none'
        ? new ToolError(s.notProtected, { detail: s.notProtectedDetail })
        : null;
    case 'change':
      return protection === 'none'
        ? new ToolError(s.noPasswordYet, { detail: s.noPasswordYetDetail })
        : null;
    case 'restrict':
      return protection === 'open-password'
        ? new ToolError(s.restrictHasPassword, { detail: s.restrictHasPasswordDetail })
        : null;
  }
}

/** The file needs its current password before this mode can open it. */
export function needsCurrentPassword(mode: Mode, state: SecurityState): boolean {
  return mode !== 'protect' && state.protection === 'open-password';
}

/** The mode writes new passwords (everything but removing them). */
export function writesPasswords(mode: Mode): boolean {
  return mode !== 'unlock';
}

/** The permissions chosen in the options. */
export function chosenPermissions(options: Options): QpdfPermissions {
  return toQpdfPermissions({
    printing: options.printing,
    changing: options.changing,
    copying: options.copying,
  });
}

/**
 * What the new file should be. `kept` is the file's present permissions, used
 * when changing a password with "Keep the current permissions" on.
 */
export function requestFor(
  mode: Exclude<Mode, 'unlock'>,
  options: Options,
  kept?: QpdfPermissions,
): EncryptionRequest {
  const chosen = choosesPermissions({ ...options, mode })
    ? chosenPermissions(options)
    : toQpdfPermissions(ALLOW_EVERYTHING);
  if (mode === 'restrict') return { openPassword: false, permissions: chosen };
  if (mode === 'change' && options.keepPermissions) {
    return { openPassword: true, permissions: kept ?? toQpdfPermissions(ALLOW_EVERYTHING) };
  }
  return { openPassword: true, permissions: chosen };
}

/**
 * The problems to show under the new-password fields. Before the person has
 * asked to run, only fields with something typed in them are judged, so an
 * empty form is not a wall of complaints.
 */
export function visibleProblems(
  problems: PasswordProblems,
  passwords: NewPasswords,
  submitted: boolean,
): PasswordProblems {
  if (submitted) return problems;
  const shown: PasswordProblems = {};
  for (const key of Object.keys(problems) as (keyof NewPasswords)[]) {
    if (passwords[key] !== '') shown[key] = problems[key];
  }
  return shown;
}

/** The passwords a person typed for one run. */
export type Passwords = NewPasswords & { current: string };

export const NO_PASSWORDS: Readonly<Passwords> = Object.freeze({
  current: '',
  userPassword: '',
  userConfirm: '',
  ownerPassword: '',
  ownerConfirm: '',
});

/** The problems of the new passwords for a mode, with the file's present permissions to keep. */
export function passwordProblems(
  mode: Mode,
  options: Options,
  passwords: NewPasswords,
  kept?: QpdfPermissions,
): PasswordProblems {
  if (!writesPasswords(mode)) return {};
  return checkNewPasswords(passwords, requestFor(mode as Exclude<Mode, 'unlock'>, options, kept));
}

export type Phase = 'checking' | 'writing' | 'verifying';

export type RunContext = {
  signal?: AbortSignal;
  /** The step under way, and for writing how far it has got (0 to 1). */
  onPhase?: (phase: Phase, fraction: number | null) => void;
  engine?: SecurityEngine;
};

export type RunResult = { name: string; bytes: Uint8Array; action: SecurityAction };

const ACTION: Record<Mode, SecurityAction> = {
  protect: 'protected',
  unlock: 'unlocked',
  change: 'password-changed',
  restrict: 'restricted',
};

/**
 * Runs one mode on a file whose state has been read. The result has been
 * opened again by the engine and found to be as asked before it is returned.
 */
export async function runMode(
  input: Blob | Uint8Array,
  fileName: string,
  state: SecurityState,
  mode: Mode,
  options: Options,
  passwords: Passwords,
  context: RunContext = {},
): Promise<RunResult> {
  const { signal, onPhase } = context;
  const base = context.engine ?? qpdfEngine;
  // Once the new file is written, what is left is opening it again to check it.
  const engine: SecurityEngine = {
    check: (...args) => base.check(...args),
    write: async (...args) => {
      const bytes = await base.write(...args);
      onPhase?.('verifying', null);
      return bytes;
    },
  };
  const problem = modeProblem(mode, state);
  if (problem) throw problem;
  const current = needsCurrentPassword(mode, state) ? passwords.current : undefined;
  if (current === '') throw new ToolError(s.enterCurrentPassword);

  const onProgress = (fraction: number) => onPhase?.('writing', fraction);
  const name = securedFileName(fileName, ACTION[mode]);

  if (mode === 'unlock') {
    onPhase?.('writing', 0);
    const bytes = await removeEncryption(input, { password: current, signal, onProgress, engine });
    return { name, bytes, action: ACTION[mode] };
  }

  let kept: QpdfPermissions | undefined;
  if (mode === 'change' && options.keepPermissions) {
    // The permissions to keep can only be read once the file is open.
    let details = state.details;
    if (current !== undefined && !details) {
      onPhase?.('checking', null);
      details = (await inspectSecurity(input, { password: current, signal, engine })).details;
    }
    kept = details?.permissions.flags;
  }
  const job = encryptionJob(passwords, requestFor(mode, options, kept));
  onPhase?.('writing', 0);
  const bytes = await applyEncryption(input, job, {
    currentPassword: current,
    signal,
    onProgress,
    engine,
  });
  if (current !== undefined) await refuseOldPassword(engine, bytes, current, job, signal);
  return { name, bytes, action: ACTION[mode] };
}

/**
 * After a change, the password that opened the old file must not open the
 * new one, unless the person chose it again as one of the new passwords.
 */
async function refuseOldPassword(
  engine: SecurityEngine,
  bytes: Uint8Array,
  old: string,
  job: { userPassword: string; ownerPassword: string },
  signal?: AbortSignal,
): Promise<void> {
  const reused = [preparePassword(old), old].some(
    (candidate) => candidate === job.userPassword || candidate === job.ownerPassword,
  );
  if (reused) return;
  const opened = await engine.check(bytes, old, signal).then(
    () => true,
    (error: unknown) => {
      if (isAbortError(error) || !isToolError(error)) throw error;
      return false;
    },
  );
  if (opened) throw new ToolError(s.oldStillOpens);
}
