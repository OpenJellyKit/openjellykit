'use client';

import { useEffect, useRef, useState } from 'react';
import {
  inspectSecurity,
  needsOwnerPassword,
  passwordStrength,
  type EncryptionMethod,
  type PasswordField,
  type SecurityState,
} from '@/engines/pdf-security';
import { isAbortError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  NO_PASSWORDS,
  modeProblem,
  needsCurrentPassword,
  passwordProblems,
  requestFor,
  runMode,
  visibleProblems,
  writesPasswords,
  type Passwords,
  type Phase,
} from './logic';
import { choosesPermissions, fields, type Mode } from './options';
import { s } from './strings';

const modeField = { mode: fields.mode };
const permissionFields = {
  limit: fields.limit,
  keepPermissions: fields.keepPermissions,
  printing: fields.printing,
  changing: fields.changing,
  copying: fields.copying,
};

const RUN_LABEL: Record<Mode, string> = {
  protect: s.runProtect,
  unlock: s.runUnlock,
  change: s.runChange,
  restrict: s.runRestrict,
};

const DONE: Record<Mode, (name: string) => string> = {
  protect: s.doneProtected,
  unlock: s.doneUnlocked,
  change: s.doneChanged,
  restrict: s.doneRestricted,
};

const CIPHER: Record<EncryptionMethod, string> = {
  'aes-256': s.cipherAes256,
  'aes-128': s.cipherAes128,
  rc4: s.cipherRc4,
  unknown: s.cipherUnknown,
};

const PRINTING = { full: s.printFull, low: s.printLow, none: s.printNone };
const CHANGING = {
  all: s.changeAll,
  comments: s.changeComments,
  forms: s.changeForms,
  assembly: s.changeAssembly,
  none: s.changeNone,
  custom: s.changeCustom,
};

type Loaded = { file: File; state: SecurityState };
type Busy = { phase: 'reading' | Phase; fraction: number | null };
type Done = { name: string; blob: Blob; mode: Mode };

function stateText(state: SecurityState): string {
  if (state.protection === 'none') return s.stateNone;
  if (state.protection === 'open-password') return s.stateOpenPassword;
  return state.details.restricted ? s.statePermissionsOnly : s.stateEncryptedOpen;
}

function strengthText(password: string): string | undefined {
  const { level, characters } = passwordStrength(password);
  if (level === 'empty') return undefined;
  if (level === 'weak') return s.strengthWeak(characters);
  return level === 'fair' ? s.strengthFair(characters) : s.strengthStrong(characters);
}

function busyLabel(busy: Busy): string {
  if (busy.phase === 'reading') return s.loadingEngine;
  if (busy.phase === 'checking') return s.checkingPassword;
  if (busy.phase === 'verifying') return s.verifying;
  return s.writing(Math.round((busy.fraction ?? 0) * 100));
}

function StateRows({ state }: { state: SecurityState }) {
  const details = state.details;
  const rows: [string, string][] = [[s.stateLabel, stateText(state)]];
  if (details) {
    rows.push([s.cipherLabel, CIPHER[details.method]]);
    rows.push([s.printingLabel, PRINTING[details.permissions.printing]]);
    rows.push([s.changingLabel, CHANGING[details.permissions.changing]]);
    rows.push([s.copyingLabel, details.permissions.copying ? s.allowed : s.notAllowed]);
  }
  return (
    <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-medium text-ink">{label}</dt>
          <dd className="text-ink-soft max-sm:mb-1.5">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ProtectPdf() {
  const runtime = useToolRuntime();
  const { checkFile } = useInputLimits();
  const { values: options, set } = useFieldValues(fields);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [passwords, setPasswords] = useState<Passwords>(NO_PASSWORDS);
  const [show, setShow] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [cleared, setCleared] = useState(false);
  const controller = useRef<AbortController | null>(null);

  // Nothing typed outlives the page's use of it: leaving the tool ends any run.
  useEffect(() => () => controller.current?.abort(), []);

  const mode = options.mode;
  const state = loaded?.state ?? null;

  function forgetPasswords() {
    setPasswords(NO_PASSWORDS);
    setShow(false);
    setSubmitted(false);
  }

  function start(): AbortSignal {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    return next.signal;
  }

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    setDone(null);
    setCleared(false);
    forgetPasswords();
    if (refusal) {
      setError(refusal);
      return;
    }
    const signal = start();
    setError(null);
    setLoaded(null);
    setBusy({ phase: 'reading', fraction: null });
    try {
      const read = await inspectSecurity(file, { signal });
      if (signal.aborted) return;
      setLoaded({ file, state: read });
    } catch (thrown) {
      if (!signal.aborted && !isAbortError(thrown)) setError(thrown);
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  /** Reads the permissions of a file that needs a password, so they can be kept. */
  async function unlockDetails() {
    if (!loaded || passwords.current === '') {
      setSubmitted(true);
      return;
    }
    const signal = start();
    setError(null);
    setBusy({ phase: 'checking', fraction: null });
    try {
      const read = await inspectSecurity(loaded.file, { password: passwords.current, signal });
      if (!signal.aborted) setLoaded({ file: loaded.file, state: read });
    } catch (thrown) {
      if (!signal.aborted && !isAbortError(thrown)) setError(thrown);
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  const kept = state?.details?.permissions.flags;
  const problems = passwordProblems(mode, options, passwords, kept);
  const shown = visibleProblems(problems, passwords, submitted);
  const mismatch = state ? modeProblem(mode, state) : null;
  const askCurrent = state !== null && needsCurrentPassword(mode, state);
  const currentMissing = askCurrent && passwords.current === '';
  // Keeping permissions needs them read first, which needs the file opened.
  const mustOpenFirst =
    mode === 'change' && options.keepPermissions && askCurrent && !state?.details;
  const writing = writesPasswords(mode) && !mustOpenFirst;
  const request = mode === 'unlock' ? null : requestFor(mode, options, kept);
  const ownerShown = request !== null && needsOwnerPassword(request);
  const userShown = mode !== 'restrict';

  async function run() {
    if (!loaded || mismatch) return;
    setSubmitted(true);
    if (currentMissing || (writing && Object.keys(problems).length > 0)) return;
    const signal = start();
    setError(null);
    setDone(null);
    setCleared(false);
    setBusy({ phase: 'writing', fraction: 0 });
    try {
      const result = await runMode(
        loaded.file,
        loaded.file.name,
        loaded.state,
        mode,
        options,
        passwords,
        {
          signal,
          onPhase: (phase, fraction) => {
            if (!signal.aborted) setBusy({ phase, fraction });
          },
        },
      );
      if (signal.aborted) return;
      setDone({ name: result.name, blob: bytesToBlob(result.bytes, 'application/pdf'), mode });
      forgetPasswords();
      setCleared(true);
    } catch (thrown) {
      if (!signal.aborted && !isAbortError(thrown)) setError(thrown);
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setBusy(null);
  }

  function type(key: keyof Passwords, value: string) {
    setDone(null);
    setCleared(false);
    setPasswords((previous) => ({ ...previous, [key]: value }));
    if (key === 'current' && loaded?.state.protection === 'open-password' && loaded.state.details) {
      // Details read with another password no longer describe what will be used.
      setLoaded({ file: loaded.file, state: { ...loaded.state, details: null } });
    }
  }

  const passwordType = show ? 'text' : 'password';
  const field = (key: PasswordField, label: string, hint?: string) => (
    <TextInput
      label={label}
      value={passwords[key]}
      onChange={(value) => type(key, value)}
      type={passwordType}
      autoComplete="new-password"
      hint={hint}
      error={shown[key]}
      mono
      disabled={busy !== null}
    />
  );

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        onFiles={(files) => void open(files)}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={loaded !== null}
        disabled={busy !== null}
      />
      {error !== null && <ErrorNotice error={error} />}
      {busy?.phase === 'reading' && (
        <div className="flex flex-col gap-2" role="status">
          <ProgressBar value={null} label={s.loadingEngine} />
          <p className="text-sm text-ink-soft">{s.loadingEngine}</p>
        </div>
      )}
      {loaded && state ? (
        <Pane title={s.fileTitle} footer={loaded.file.name}>
          <div className="flex flex-col gap-5">
            <StateRows state={state} />
            {state.repaired && <Notice tone="warn">{s.repaired}</Notice>}
            <FieldsForm
              fields={modeField}
              values={options}
              onChange={(key, value) => {
                setDone(null);
                setError(null);
                setSubmitted(false);
                set(key, value);
              }}
            />
            {mismatch ? (
              <Notice tone="warn" title={mismatch.message}>
                {mismatch.detail}
              </Notice>
            ) : (
              <>
                {mode === 'unlock' && (
                  <Notice tone="info">
                    {state.protection === 'permissions-only'
                      ? s.permissionsOnlyUnlock
                      : s.unlockNoCracking}
                  </Notice>
                )}
                {askCurrent && (
                  <div className="flex flex-col gap-2">
                    <TextInput
                      label={mode === 'unlock' ? s.password : s.currentPassword}
                      value={passwords.current}
                      onChange={(value) => type('current', value)}
                      type={passwordType}
                      autoComplete="off"
                      hint={s.currentPasswordHint}
                      error={submitted && currentMissing ? s.enterCurrentPassword : undefined}
                      mono
                      disabled={busy !== null}
                    />
                    {mustOpenFirst && (
                      <Button
                        className="self-start"
                        disabled={busy !== null}
                        onClick={() => void unlockDetails()}
                      >
                        {s.openWithPassword}
                      </Button>
                    )}
                  </div>
                )}
                {writing && (
                  <>
                    <FieldsForm
                      fields={permissionFields}
                      values={options}
                      onChange={(key, value) => {
                        setDone(null);
                        set(key, value as (typeof options)[typeof key]);
                      }}
                    />
                    {(mode === 'restrict' || (request && needsOwnerPassword(request))) && (
                      <Notice tone="info">{s.advisoryNote}</Notice>
                    )}
                    {choosesPermissions(options) && (
                      <p className="text-sm text-ink-soft">{s.screenReaders}</p>
                    )}
                    {userShown && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {field(
                          'userPassword',
                          mode === 'change' ? s.newPassword : s.openPassword,
                          strengthText(passwords.userPassword) ?? s.strengthNote,
                        )}
                        {field('userConfirm', s.confirmPassword)}
                      </div>
                    )}
                    {ownerShown && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {field('ownerPassword', s.ownerPassword, s.ownerPasswordHint)}
                        {field('ownerConfirm', s.confirmOwnerPassword)}
                      </div>
                    )}
                    <Notice tone="warn">{s.forgetWarning}</Notice>
                  </>
                )}
                {(askCurrent || writing) && (
                  <Toggle label={s.showPasswords} checked={show} onChange={setShow} />
                )}
                {!mustOpenFirst && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="primary" disabled={busy !== null} onClick={() => void run()}>
                      {RUN_LABEL[mode]}
                    </Button>
                    {busy !== null && busy.phase !== 'reading' && (
                      <Button onClick={cancel}>{s.cancel}</Button>
                    )}
                  </div>
                )}
                {busy !== null && busy.phase !== 'reading' && (
                  <div className="flex flex-col gap-2">
                    <ProgressBar value={busy.fraction} label={busyLabel(busy)} />
                    <p className="text-sm text-ink-soft">{busyLabel(busy)}</p>
                  </div>
                )}
                {submitted && writing && Object.keys(problems).length > 0 && busy === null && (
                  <p className="text-sm text-danger" role="alert">
                    {s.fixProblems}
                  </p>
                )}
              </>
            )}
            <div role="status" aria-live="polite">
              {done !== null && (
                <Notice
                  tone="ok"
                  title={DONE[done.mode](done.name)}
                  actions={
                    <DownloadButton
                      filename={done.name}
                      content={done.blob}
                      label={s.download}
                      variant="primary"
                    />
                  }
                >
                  <p>{done.mode === 'unlock' ? s.doneCheckedUnlocked : s.doneChecked}</p>
                  {cleared && <p>{s.passwordsCleared}</p>}
                </Notice>
              )}
            </div>
          </div>
        </Pane>
      ) : (
        busy === null && <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
      )}
    </ToolLayout>
  );
}
