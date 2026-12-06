/**
 * The jobs `runQpdf` can run, as typed options, and how qpdf's answers are
 * read. Pure: no DOM, no worker. qpdf.ts runs these in a worker; the unit tests
 * run them against the real engine in Node.
 *
 * qpdf's command line is never exposed. Each job builds its own argument list
 * from checked options, so nothing a person types becomes an option.
 */
import { ToolError } from '../errors';
import { s } from '@/strings/vendor/qpdf';

/** What a reader of an encrypted PDF may do without the owner password. */
export type QpdfPermissions = {
  /** Full quality, low resolution only, or not at all. */
  printing: 'full' | 'low' | 'none';
  /** Copy or extract text and images. */
  copying: boolean;
  /** Change the content of pages (qpdf's "modify other"). */
  editing: boolean;
  /** Add or change comments and other annotations. */
  annotating: boolean;
  /** Fill in form fields. */
  fillingForms: boolean;
  /** Insert, delete, rotate and reorder pages. */
  assembling: boolean;
};

export const ALL_PERMISSIONS: Readonly<QpdfPermissions> = Object.freeze({
  printing: 'full',
  copying: true,
  editing: true,
  annotating: true,
  fillingForms: true,
  assembling: true,
});

export type QpdfEncryptJob = {
  readonly kind: 'encrypt';
  readonly userPassword: string;
  readonly ownerPassword: string;
  readonly bits: 256;
  readonly permissions: Readonly<QpdfPermissions>;
};
export type QpdfDecryptJob = { readonly kind: 'decrypt'; readonly password?: string };
export type QpdfCheckJob = { readonly kind: 'check' };
export type QpdfWriteJob = QpdfEncryptJob | QpdfDecryptJob;
export type QpdfJob = QpdfWriteJob | QpdfCheckJob;

/** What `check()` finds out about a PDF. */
export type QpdfReport = {
  encrypted: boolean;
  /**
   * The file is encrypted with a user password and no password was given, so
   * nothing more could be read. The other fields then say nothing.
   */
  passwordRequired: boolean;
  /** The password given was the owner password: it lifts every restriction. */
  ownerPasswordMatched: boolean;
  /** The file opened as a reader would open it (with no password, or the user password). */
  userPasswordMatched: boolean;
  /** Key length in bits: 256, 128, 40, or 0 when not encrypted. */
  bits: number;
  /** "AESv3" (AES-256), "AESv2" (AES-128), "RC4", or "none". */
  method: string;
  /** What a reader may do without the owner password. All allowed when not encrypted. */
  permissions: QpdfPermissions;
  /** qpdf had to repair the file to read it, or warned about something in it. */
  warnings: boolean;
};

/** PDF 2.0 (and AES-256) passwords are UTF-8, and only the first 127 bytes count. */
const MAX_PASSWORD_BYTES = 127;

function checkPassword(password: string): void {
  if (password.includes('\u0000')) {
    throw new ToolError(s.passwordHasNul, { detail: s.passwordHasNulDetail });
  }
  const bytes = new TextEncoder().encode(password).length;
  if (bytes > MAX_PASSWORD_BYTES) {
    throw new ToolError(s.passwordTooLong, { detail: s.passwordTooLongDetail(bytes) });
  }
}

/**
 * Encrypts with AES-256. The user password opens the file (it may be empty,
 * so anyone can open it and only the permissions apply); the owner password
 * lifts the restrictions and must not be empty.
 */
export function encrypt(options: {
  userPassword: string;
  ownerPassword: string;
  bits: 256;
  permissions?: Partial<QpdfPermissions>;
}): QpdfEncryptJob {
  if (options.bits !== 256) throw new RangeError('qpdf jobs only encrypt with 256-bit AES');
  checkPassword(options.userPassword);
  checkPassword(options.ownerPassword);
  if (options.ownerPassword === '') {
    throw new ToolError(s.ownerPasswordRequired, { detail: s.ownerPasswordRequiredDetail });
  }
  const permissions = Object.freeze({ ...ALL_PERMISSIONS, ...options.permissions });
  // The open password would then be the owner password too, which lifts every restriction.
  const restricted = (Object.keys(ALL_PERMISSIONS) as (keyof QpdfPermissions)[]).some(
    (key) => permissions[key] !== ALL_PERMISSIONS[key],
  );
  if (restricted && options.ownerPassword === options.userPassword) {
    throw new ToolError(s.ownerPasswordSame, { detail: s.ownerPasswordSameDetail });
  }
  return {
    kind: 'encrypt',
    userPassword: options.userPassword,
    ownerPassword: options.ownerPassword,
    bits: 256,
    permissions,
  };
}

/** Removes encryption. Needs the user or owner password unless the file opens without one. */
export function decrypt(options: { password?: string } = {}): QpdfDecryptJob {
  if (options.password !== undefined) checkPassword(options.password);
  return { kind: 'decrypt', password: options.password };
}

/** Reads whether and how a PDF is encrypted, and what its permissions are. */
export function check(): QpdfCheckJob {
  return { kind: 'check' };
}

/** Where the worker puts the input and finds the output in qpdf's memory file system. */
export const INPUT_PATH = '/input.pdf';
export const OUTPUT_PATH = '/output.pdf';

const yesNo = (allowed: boolean) => (allowed ? 'y' : 'n');

/** The password that opens the input: a decrypt job's own, or the one passed beside the job. */
export function openingPassword(job: QpdfJob, password?: string): string | undefined {
  const value = job.kind === 'decrypt' && job.password !== undefined ? job.password : password;
  return value === undefined || value === '' ? undefined : value;
}

/** qpdf's arguments for a job, without the program name. */
export function qpdfArgv(job: QpdfJob, password?: string): string[] {
  const opening = openingPassword(job, password);
  if (opening !== undefined) checkPassword(opening);
  const open = opening === undefined ? [] : [`--password=${opening}`];
  switch (job.kind) {
    case 'encrypt': {
      const p = job.permissions;
      return [
        ...open,
        '--progress',
        INPUT_PATH,
        '--encrypt',
        `--user-password=${job.userPassword}`,
        `--owner-password=${job.ownerPassword}`,
        '--bits=256',
        `--print=${p.printing}`,
        `--extract=${yesNo(p.copying)}`,
        `--modify-other=${yesNo(p.editing)}`,
        `--annotate=${yesNo(p.annotating)}`,
        `--form=${yesNo(p.fillingForms)}`,
        `--assemble=${yesNo(p.assembling)}`,
        '--',
        OUTPUT_PATH,
      ];
    }
    case 'decrypt':
      return [...open, '--progress', '--decrypt', INPUT_PATH, OUTPUT_PATH];
    case 'check':
      return [...open, '--json', '--json-key=encrypt', INPUT_PATH];
  }
}

/** What happened in the worker: qpdf's exit code and everything it printed. */
export type QpdfRun = {
  /** 0 done, 3 done with warnings, 2 failed; null when qpdf did not finish. */
  code: number | null;
  stdout: string[];
  stderr: string[];
  /** Set when something threw: while loading the engine, or inside qpdf. */
  crash?: { stage: 'start' | 'run'; message: string };
  output?: Uint8Array;
};

/** The fraction of the output written, from one line of `--progress` output. */
export function progressOf(line: string): number | null {
  const match = /write progress: (\d{1,3})%/.exec(line);
  return match ? Math.min(1, Number(match[1]) / 100) : null;
}

const OUT_OF_MEMORY =
  /\bOOM\b|out of memory|bad_alloc|Cannot enlarge memory|allocation failed|Array buffer allocation|Maximum call stack/i;

/** qpdf's last complaint, without the program name and the internal file name in front. */
function lastMessage(lines: string[]): string {
  const meaningful = lines.map((line) => line.trim()).filter(Boolean);
  const last = meaningful.at(-1) ?? '';
  return last
    .replace(/^[^:\s]*this\.program:\s*/, '')
    .replace(/^qpdf:\s*/, '')
    .replace(`${INPUT_PATH}: `, '')
    .replace(`${INPUT_PATH} `, '');
}

/** Throws the error a person should see for a run that did not succeed. */
function failure(job: QpdfJob, run: QpdfRun, password?: string): never {
  const said = [...run.stderr, run.crash?.message ?? ''].join('\n');
  if (OUT_OF_MEMORY.test(said)) {
    throw new ToolError(s.outOfMemory, { detail: s.outOfMemoryDetail });
  }
  if (run.crash?.stage === 'start') {
    throw new ToolError(s.startFailed, { detail: run.crash.message });
  }
  if (/invalid password/i.test(said)) {
    if (openingPassword(job, password) === undefined) {
      throw new ToolError(s.passwordRequired, { detail: s.passwordRequiredDetail });
    }
    throw new ToolError(s.wrongPassword, { detail: s.wrongPasswordDetail });
  }
  // qpdf answers a malformed command with its usage text. The arguments are
  // built here, so that is a bug, not something the person can fix.
  if (/--help/.test(said))
    throw new Error(`qpdf refused its arguments: ${lastMessage(run.stderr)}`);
  if (run.code === 2) {
    throw new ToolError(s.damaged, { detail: s.damagedDetail(lastMessage(run.stderr)) });
  }
  throw new ToolError(s.failed, {
    detail: run.crash ? lastMessage([run.crash.message]) : lastMessage(run.stderr),
  });
}

const succeeded = (run: QpdfRun) => !run.crash && (run.code === 0 || run.code === 3);

/** The bytes a write job produced, or the error to show. */
export function writeResult(job: QpdfWriteJob, run: QpdfRun, password?: string): Uint8Array {
  if (!succeeded(run)) failure(job, run, password);
  if (!run.output) throw new ToolError(s.failed);
  return run.output;
}

type Capabilities = {
  extract?: boolean;
  modifyother?: boolean;
  modifyannotations?: boolean;
  modifyforms?: boolean;
  modifyassembly?: boolean;
  printhigh?: boolean;
  printlow?: boolean;
};

function permissionsFrom(capabilities: Capabilities): QpdfPermissions {
  return {
    printing: capabilities.printhigh ? 'full' : capabilities.printlow ? 'low' : 'none',
    copying: capabilities.extract === true,
    editing: capabilities.modifyother === true,
    annotating: capabilities.modifyannotations === true,
    fillingForms: capabilities.modifyforms === true,
    assembling: capabilities.modifyassembly === true,
  };
}

/** What `check()` found, or the error to show. */
export function checkResult(job: QpdfCheckJob, run: QpdfRun, password?: string): QpdfReport {
  if (!succeeded(run)) {
    const said = run.stderr.join('\n');
    if (
      !run.crash &&
      /invalid password/i.test(said) &&
      openingPassword(job, password) === undefined
    ) {
      return {
        encrypted: true,
        passwordRequired: true,
        ownerPasswordMatched: false,
        userPasswordMatched: false,
        bits: 0,
        method: 'unknown',
        permissions: { ...ALL_PERMISSIONS },
        warnings: false,
      };
    }
    failure(job, run, password);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(run.stdout.join('\n'));
  } catch (cause) {
    throw new ToolError(s.failed, { cause });
  }
  const encryptKey = (parsed as { encrypt?: unknown } | null)?.encrypt as
    | {
        encrypted?: boolean;
        ownerpasswordmatched?: boolean;
        userpasswordmatched?: boolean;
        capabilities?: Capabilities;
        parameters?: { bits?: number; method?: string };
      }
    | undefined;
  if (!encryptKey || typeof encryptKey.encrypted !== 'boolean') throw new ToolError(s.failed);
  const encrypted = encryptKey.encrypted;
  return {
    encrypted,
    passwordRequired: false,
    ownerPasswordMatched: encrypted && encryptKey.ownerpasswordmatched === true,
    userPasswordMatched: encrypted && encryptKey.userpasswordmatched === true,
    bits: encrypted ? (encryptKey.parameters?.bits ?? 0) : 0,
    method: encrypted ? (encryptKey.parameters?.method ?? 'unknown') : 'none',
    permissions: encrypted
      ? permissionsFrom(encryptKey.capabilities ?? {})
      : { ...ALL_PERMISSIONS },
    warnings: run.code === 3,
  };
}

/** The message the page sends the worker. */
export type QpdfWorkerRequest = {
  argv: string[];
  input: Blob | Uint8Array;
  /** Read the output file back: write jobs only. */
  readOutput: boolean;
  /** Absolute URLs of the engine files under /vendor/qpdf/. */
  scriptUrl: string;
  wasmUrl: string;
};

/** The messages the worker sends back. */
export type QpdfWorkerMessage =
  { type: 'progress'; fraction: number } | { type: 'done'; run: QpdfRun };

/** The part of an Emscripten module of qpdf that a job uses. */
export type QpdfModule = {
  callMain(args: string[]): number;
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
  };
};
export type QpdfFactory = (options: { locateFile: () => string }) => Promise<QpdfModule>;

const messageOf = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/**
 * Runs one job in a fresh instance of the engine and reports what happened.
 * Never throws: every failure is described in the returned run.
 *
 * The engine prints through console.log and console.error, which it binds
 * when an instance is created, so they are taken over for the job and given
 * back afterwards. In the worker that is all the worker does.
 */
export async function executeQpdf(
  request: Pick<QpdfWorkerRequest, 'argv' | 'input' | 'readOutput' | 'wasmUrl'>,
  loadFactory: () => Promise<QpdfFactory>,
  onProgress?: (fraction: number) => void,
): Promise<QpdfRun> {
  const run: QpdfRun = { code: null, stdout: [], stderr: [] };
  const { log, error, warn } = console;
  Object.assign(console, {
    log: (...parts: unknown[]) => {
      const line = parts.join(' ');
      run.stdout.push(line);
      const fraction = progressOf(line);
      if (fraction !== null) onProgress?.(fraction);
    },
    error: (...parts: unknown[]) => run.stderr.push(parts.join(' ')),
    warn: (...parts: unknown[]) => run.stderr.push(parts.join(' ')),
  });

  try {
    let qpdf: QpdfModule;
    try {
      const create = await loadFactory();
      qpdf = await create({ locateFile: () => request.wasmUrl });
      const input = request.input;
      qpdf.FS.writeFile(
        INPUT_PATH,
        input instanceof Uint8Array ? input : new Uint8Array(await input.arrayBuffer()),
      );
    } catch (error) {
      run.crash = { stage: 'start', message: messageOf(error) };
      return run;
    }

    try {
      run.code = qpdf.callMain(request.argv);
    } catch (error) {
      run.crash = { stage: 'run', message: messageOf(error) };
      return run;
    }

    if (request.readOutput && (run.code === 0 || run.code === 3)) {
      try {
        const output = qpdf.FS.readFile(OUTPUT_PATH);
        // Moved, not copied, to the page; a view into the engine's memory
        // would move all of that memory with it.
        run.output = output.byteLength === output.buffer.byteLength ? output : output.slice();
      } catch (error) {
        run.crash = { stage: 'run', message: messageOf(error) };
      }
    }
    return run;
  } finally {
    Object.assign(console, { log, error, warn });
  }
}
