/**
 * Walks the installed production dependency tree.
 *
 * "Production" means everything reachable from the `dependencies` of the root
 * package.json: those are the packages client code is allowed to import (a
 * test keeps `src/` from importing anything else), so their whole closure is
 * what can end up in a browser bundle. devDependencies are tools that run on
 * the build machine and are not part of it, except the few whose output ships
 * (SHIPPED_DEV_DEPENDENCIES in policy.mjs), which are walked as well.
 *
 * The walk follows what is actually installed in node_modules rather than
 * re-reading the lockfile, so it sees the same files the bundler does and
 * works with any package manager layout.
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import * as defaultPolicy from './policy.mjs';
import { declaredLicense } from './spdx.mjs';

function readPackageJson(dir) {
  return JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
}

/**
 * Finds an installed dependency the way Node does: nearest node_modules first.
 * The search stops at `root`, so a package missing here is never "found" in
 * some other project further up the disk.
 */
export function resolveDependency(fromDir, name, root) {
  let dir = fromDir;
  for (;;) {
    if (path.basename(dir) !== 'node_modules') {
      const candidate = path.join(dir, 'node_modules', ...name.split('/'));
      if (existsSync(path.join(candidate, 'package.json'))) return realpathSync(candidate);
    }
    const parent = path.dirname(dir);
    if (dir === root || parent === dir) return null;
    dir = parent;
  }
}

/**
 * A platform binary: a package that names an operating system, CPU or C
 * library (the SWC compiler, the sharp image library) and is not built for
 * WebAssembly, which a browser can load.
 */
function isPlatformBinary(pkg) {
  const cpu = [pkg.cpu ?? []].flat();
  return Boolean(pkg.os || pkg.cpu || pkg.libc) && !cpu.includes('wasm32');
}

/**
 * Whether a package is left out of the gate and the page as a native binary.
 * Which of them is installed differs from machine to machine, so listing them
 * would make the page depend on where it was built. Only a platform binary
 * reached through an optional dependency, never a direct one, that matches an
 * entry of NATIVE_BINARIES in policy.mjs by name and licence qualifies;
 * anything else that declares a platform is assessed like every other package.
 */
function isKnownNativeBinary(pkg, { direct, optional }, policy) {
  if (direct || !optional || !isPlatformBinary(pkg)) return false;
  const license = declaredLicense(pkg);
  return policy.NATIVE_BINARIES.some(
    (entry) => entry.name.test(pkg.name) && entry.licenses.includes(license),
  );
}

/**
 * Returns `{ packages, native }`, both sorted by name then version.
 *
 * Each entry: `{ name, version, dir, pkg, direct, requiredBy }` where
 * `requiredBy` lists the packages (or "package.json") that depend on it.
 *
 * Followed: `dependencies`, `optionalDependencies` when installed, and
 * `peerDependencies` unless marked optional. An optional peer is something the
 * package can work without; when the site does use one at runtime it is also a
 * direct dependency and is reached that way. The dependencies of a native
 * binary are followed too.
 */
export function walkProductionTree(rootDir, policy = defaultPolicy) {
  const root = realpathSync(rootDir);
  const rootPkg = readPackageJson(root);
  const seen = new Map();
  const native = new Map();

  function visitDependencies(dir, pkg, key) {
    const optionalPeers = new Set(
      Object.entries(pkg.peerDependenciesMeta ?? {})
        .filter(([, meta]) => meta?.optional)
        .map(([name]) => name),
    );
    const required = Object.keys(pkg.dependencies ?? {});
    const optional = [
      ...Object.keys(pkg.optionalDependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}).filter((name) => !optionalPeers.has(name)),
    ];
    for (const name of new Set([...required, ...optional])) {
      const resolved = resolveDependency(dir, name, root);
      const viaOptional = name in (pkg.optionalDependencies ?? {}) && !required.includes(name);
      if (resolved) {
        visit(resolved, key, false, viaOptional);
      } else if (required.includes(name) && !(name in (pkg.optionalDependencies ?? {}))) {
        throw new Error(
          `${key} depends on ${name}, which is not installed. Run "pnpm install" and try again.`,
        );
      }
    }
  }

  function visit(dir, requiredBy, direct, optional = false) {
    const pkg = readPackageJson(dir);
    const key = `${pkg.name}@${pkg.version}`;
    if (isKnownNativeBinary(pkg, { direct, optional }, policy)) {
      if (native.has(key)) return;
      native.set(key, { name: pkg.name, version: pkg.version, dir, pkg });
      visitDependencies(dir, pkg, key);
      return;
    }
    const existing = seen.get(key);
    if (existing) {
      existing.requiredBy.add(requiredBy);
      existing.direct ||= direct;
      return;
    }
    seen.set(key, {
      name: pkg.name,
      version: pkg.version,
      dir,
      pkg,
      direct,
      requiredBy: new Set([requiredBy]),
    });

    visitDependencies(dir, pkg, key);
  }

  for (const name of Object.keys(rootPkg.dependencies ?? {}).sort()) {
    const resolved = resolveDependency(root, name, root);
    if (!resolved) {
      throw new Error(`${name} is in package.json but not installed. Run "pnpm install".`);
    }
    visit(resolved, 'package.json', true);
  }
  for (const name of policy.SHIPPED_DEV_DEPENDENCIES ?? []) {
    const resolved = name in (rootPkg.devDependencies ?? {}) && resolveDependency(root, name, root);
    if (!resolved) {
      throw new Error(
        `SHIPPED_DEV_DEPENDENCIES names ${name}, which is not an installed devDependency in package.json.`,
      );
    }
    visit(resolved, 'package.json', true);
  }

  // Plain code-unit order, not localeCompare: the same on every machine.
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const sorted = (map) =>
    [...map.values()].sort(
      (a, b) => order(a.name.toLowerCase(), b.name.toLowerCase()) || order(a.version, b.version),
    );
  return {
    packages: sorted(seen).map((entry) => ({ ...entry, requiredBy: [...entry.requiredBy].sort() })),
    native: sorted(native),
  };
}

/*
 * Besides LICENSE and NOTICE, this takes the plural forms and the collected
 * notices of bundled code (THIRD-PARTY-NOTICES.md, THIRD_PARTY_LICENSES.md,
 * ThirdPartyNotices.txt), but never a code file that happens to share a name.
 */
const NOTICE_FILE =
  /^(?!.*\.(?:[cm]?[jt]sx?|json|map)$)(?:(?:licen[cs]es?|copying|notices?|copyright|copyrightnotice|unlicen[cs]e|patents)(?:[-_.].*)?|.*[-_.]licen[cs]es?(?:\.[a-z]+)?|third[-_]?party[-_]?(?:notices?|licen[cs]es?)(?:[-_.].*)?)$/i;

/** A file holding the package's own licence, as opposed to a notice about other work. */
const LICENCE_FILE =
  /^(?:(?:licen[cs]e|copying|unlicen[cs]e)(?:[-_.].*)?|.*[-_.]licen[cs]e(?:\.[a-z]+)?)$/i;

export function isLicenceFile(name) {
  return LICENCE_FILE.test(name) && !/^third[-_]?party/i.test(name);
}

/**
 * The licence, notice and patent files in a package's top folder, in a stable
 * order with the licence itself first.
 */
export function findNoticeFiles(dir) {
  const rank = (name) => (/^(licen[cs]e|copying|unlicen)/i.test(name) ? 0 : 1);
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && NOTICE_FILE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}
