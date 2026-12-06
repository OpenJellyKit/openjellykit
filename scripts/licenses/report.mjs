/**
 * Builds the licence report: what the /licenses/ page shows and the notice
 * files it links to. Everything is derived from the installed dependency tree,
 * the vendor plan and the records in third-party/; nothing is listed by hand.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { planVendor, SERVED_MANIFEST, servedPathOf } from '../copy-vendor.mjs';
import {
  fileUrl,
  findTextProblems,
  readBundled,
  readEngines,
  ROOT,
  sha256,
  standardLicenseText,
  storedTextPath,
  textEntry,
  treeUrl,
} from './engines.mjs';
import { runGate } from './gate.mjs';
import * as defaultPolicy from './policy.mjs';
import { parseExpression, satisfy } from './spdx.mjs';
import { findNoticeFiles, isLicenceFile, walkProductionTree } from './tree.mjs';

/** Folder under public/ that holds one notice file per package. */
export const NOTICES_DIR = 'notices';
export const ALL_NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';

/** File name of a package's notice: "@scope/name" 1.2.3 becomes "scope__name@1.2.3.txt". */
export function noticeFileName(name, version) {
  return `${name.replace(/^@/, '').replace('/', '__')}@${version}.txt`;
}

function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // A few old packages ship Latin-1 licence files.
    return bytes.toString('latin1');
  }
}

function withFinalNewline(text) {
  const clean = text.replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  return clean.endsWith('\n') ? clean : `${clean}\n`;
}

/**
 * The first copyright line of a licence text, tidied for display: no e-mail
 * addresses or web addresses, no "All rights reserved", at most 120
 * characters. The notice file keeps the original.
 */
export function firstCopyrightLine(text) {
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^[\s/*#>%-]+/, '').trim();
    // A holder line starts with the word or the sign; "(c) You must retain..."
    // is a clause of the Apache licence, not a copyright line.
    if (!/^(?:copyright\b|©|\(c\)\s*\d{4})/i.test(line)) continue;
    // Template lines: "Copyright [yyyy] [name of copyright owner]".
    if (/\[yyyy\]|<year>|\{yyyy\}/i.test(line)) continue;
    // "Copyright notice", "Copyright and related rights": headings, not holders.
    if (!/\d{4}|\(c\)|©/i.test(line)) continue;
    const tidy = line
      .replace(/<[^>]*>/g, '')
      .replace(/\(?https?:\/\/[^\s)]*\)?/g, '')
      .replace(/\S+@\S+\.\S+/g, '')
      .replace(/\((?=[^\s)]*[@.])[^\s)]*\)/g, '')
      .replace(/all rights reserved\.?/i, '')
      .replace(/\s+/g, ' ')
      .replace(/[\s,.;:]+$/, '')
      .trim();
    // Nothing left but the word and a year: the holder was only an address.
    // Later lines belong to other works, so the package's author is used instead.
    if (/^(?:copyright|©|\(c\)|[\s\d,–-]|present)*$/i.test(tidy)) return '';
    return tidy.length > 120 ? `${tidy.slice(0, 117).trimEnd()}...` : tidy;
  }
  return '';
}

function authorName(pkg) {
  const author = pkg.author;
  const raw = typeof author === 'string' ? author : (author?.name ?? '');
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
}

function homepage(pkg) {
  const repository = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  const fromRepository = (repository ?? '')
    .trim()
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@/, 'https://')
    .replace(/^git@github\.com:/, 'https://github.com/')
    .replace(/^github:/, 'https://github.com/')
    // npm's shorthand: "owner/repo" means a GitHub repository.
    .replace(/^(?=[\w.-]+\/[\w.-]+$)/, 'https://github.com/')
    .replace(/\.git$/, '');
  if (/^https?:\/\//.test(fromRepository)) return fromRepository;
  if (typeof pkg.homepage === 'string' && /^https?:\/\//.test(pkg.homepage)) return pkg.homepage;
  return `https://www.npmjs.com/package/${pkg.name}`;
}

/** "(MIT OR Apache-2.0)" and "MIT OR Apache-2.0" are the same expression. */
function withoutOuterParentheses(expression) {
  return /^\([^()]*\)$/.test(expression) ? expression.slice(1, -1) : expression;
}

function describeChoice(assessment) {
  if (assessment.correction) {
    return `Its package.json says "${assessment.declared}". ${assessment.correction.evidence}`;
  }
  if (assessment.status === 'permissive' && /\bOR\b/.test(assessment.license)) {
    return `Offered under ${withoutOuterParentheses(assessment.license)}. This site uses it under ${assessment.elected.join(' AND ')}.`;
  }
  return '';
}

/**
 * The notice for one package: the text of the file published for it, plus the
 * few facts the page shows.
 */
export function buildPackageNotice(entry, assessment, engines, policy = defaultPolicy) {
  const problems = [];
  const license = assessment.elected.join(' AND ') || assessment.license;
  const declared = withoutOuterParentheses(assessment.declared);
  const choice = describeChoice(assessment);
  const note = policy.PACKAGE_NOTES.get(entry.name) ?? '';
  const header = [`${entry.name} ${entry.version}`, `License: ${license}`];
  if (choice) header.push(choice);
  if (note) header.push(note);
  header.push(`Source: ${homepage(entry.pkg)}`);

  const sections = [];
  let copyright = '';
  const files = findNoticeFiles(entry.dir);
  for (const file of files) {
    const text = withFinalNewline(decode(readFileSync(path.join(entry.dir, file))));
    copyright ||= firstCopyrightLine(text);
    sections.push(`---- ${file} (from the package) ----\n\n${text}`);
  }

  // A NOTICE or a list of third-party credits is not the package's own licence:
  // without a licence file, the licence text still has to come from somewhere.
  if (!files.some(isLicenceFile)) {
    const record = Object.values(engines)
      .flatMap((engine) => engine.packages)
      .find((pkg) => pkg.name === entry.name);
    const author = authorName(entry.pkg);
    header.push('The published package contains no license file.');
    if (author) header.push(`Its package.json names the author as ${author}.`);

    if (record?.licenseText) {
      header.push(`Served from /${record.served}/, where SOURCE.txt identifies its source.`);
      const stored = [
        { text: record.licenseText, as: 'LICENSE.txt' },
        ...(record.extraTexts ?? []),
      ];
      for (const item of stored) {
        const text = withFinalNewline(readFileSync(storedTextPath(item.text), 'utf8'));
        sections.push(`---- /${record.served}/${item.as} ----\n\n${text}`);
      }
    } else {
      for (const id of assessment.elected) {
        const text = standardLicenseText(id);
        if (text === null) {
          problems.push(
            `${entry.name}@${entry.version} ships no licence file and no standard text of ${id} is stored. Add "${id}" to third-party/standard-licenses.json and run scripts/licenses/fetch-upstream-texts.mjs.`,
          );
          continue;
        }
        sections.push(
          `---- Standard text of the ${id} license (placeholders are part of that text) ----\n\n${withFinalNewline(text)}`,
        );
      }
    }
  }

  // Apache-2.0 texts and packages without a licence file name no holder; the
  // author recorded in package.json is the attribution there is.
  const author = authorName(entry.pkg);
  const credit = copyright || (author ? `By ${author}` : '');

  return {
    fileName: noticeFileName(entry.name, entry.version),
    text: `${header.join('\n')}\n\n${sections.join('\n')}`,
    summary: {
      name: entry.name,
      version: entry.version,
      license,
      ...(declared && declared !== license ? { declared } : {}),
      ...(credit ? { credit } : {}),
      notice: `/${NOTICES_DIR}/${noticeFileName(entry.name, entry.version)}`,
      direct: entry.direct,
      ...(note ? { note } : {}),
      ...(assessment.status === 'exception' ? { copyleft: true } : {}),
    },
    problems,
  };
}

function shortSource(repository, commit) {
  const name = new URL(repository).pathname.replace(/^\//, '');
  return `${name} at ${commit.slice(0, 10)}`;
}

function describeRef(component) {
  if (component.refType === 'tag') return `tag ${component.ref}`;
  if (component.refType === 'branch') {
    return `head of branch ${component.ref}, dated ${component.commitDate}`;
  }
  if (component.refType === 'submodule') return `submodule ${component.ref}`;
  return component.refNote ?? '';
}

/** One engine as the page shows it. `served` is the set of planned vendor paths. */
export function buildEngineNotice(id, engine, served) {
  const problems = [];
  const link = (label, vendorPath) => {
    if (!served.has(vendorPath))
      problems.push(`The page would link to /vendor/${vendorPath}, which is not served.`);
    return { label, href: `/vendor/${vendorPath}` };
  };
  const folderOf = (pkg) => pkg.served.replace(/^vendor\//, '');
  const built = engine.packages.filter((pkg) => engine.build?.commands?.[pkg.name]);

  const packages = engine.packages.map((pkg) => {
    const repository = pkg.repository ?? engine.build.repository;
    const command = engine.build?.commands?.[pkg.name];
    return {
      name: pkg.name,
      version: pkg.version,
      license: pkg.license,
      role: pkg.role,
      folder: `/${pkg.served}/`,
      texts: [
        link('License text', `${folderOf(pkg)}/LICENSE.txt`),
        ...(pkg.extraTexts ?? []).map((extra) => link(extra.as, `${folderOf(pkg)}/${extra.as}`)),
        link('Source record', `${folderOf(pkg)}/SOURCE.txt`),
      ],
      source: {
        label: shortSource(repository, pkg.commit),
        href: treeUrl(repository, pkg.commit),
        commit: pkg.commit,
        basis: pkg.commitSource,
      },
      ...(pkg.licenseNote ? { note: pkg.licenseNote } : {}),
      ...(command
        ? {
            build: {
              command,
              files: engine.build.files.map((file) => ({
                label: file,
                href: fileUrl(repository, pkg.commit, file),
              })),
            },
          }
        : {}),
    };
  });

  const components = engine.components.map((component) => {
    const texts = [];
    for (const raw of component.texts ?? []) {
      const { file } = textEntry(raw);
      // The same texts sit beside every built package; link the first copy.
      texts.push(link(file, `${folderOf(built[0])}/third-party/${component.id}/${file}`));
    }
    for (const text of component.packageTexts ?? []) {
      const vendorPath = servedPathOf(text.package, text.path);
      if (!vendorPath) {
        problems.push(
          `${text.package}/${text.path} is named as a licence file but is not copied to public/vendor/.`,
        );
        continue;
      }
      texts.push(link(vendorPath.split('/').pop(), vendorPath));
    }
    return {
      name: component.name,
      version: component.version,
      license: component.license,
      ...(component.licenseNote ? { note: component.licenseNote } : {}),
      ...(component.copyleft ? { copyleft: true } : {}),
      ...(component.repository
        ? {
            source: {
              label: shortSource(component.repository, component.commit),
              href: treeUrl(component.repository, component.commit),
              commit: component.commit,
              basis: describeRef(component),
            },
          }
        : {}),
      texts,
    };
  });

  return {
    notice: {
      id,
      title: engine.title,
      summary: engine.summary,
      packages,
      ...(engine.build?.toolchain ? { toolchain: engine.build.toolchain } : {}),
      ...(engine.configure ? { options: engine.configure } : {}),
      ...(engine.build?.identical ? { buildNote: engine.build.identical } : {}),
      components,
    },
    problems,
  };
}

/**
 * The libraries allowed under the LGPL as separate files
 * (SEPARATE_FILE in policy.mjs), as the page shows them: for each, the
 * served files with their checksums, and for every LGPL library inside them
 * its version, licence, copyright notice (with the upstream file it was read
 * from), source repository and tag, and the licence texts beside it.
 * `plan` is the vendor plan, `{ to, read }` per served file.
 */
export function buildLgplNotices(engines, plan, policy = defaultPolicy) {
  const problems = [];
  const byPath = new Map(plan.map((file) => [file.to, file]));
  const link = (label, vendorPath) => {
    if (!byPath.has(vendorPath))
      problems.push(`The page would link to /vendor/${vendorPath}, which is not served.`);
    return { label, href: `/vendor/${vendorPath}` };
  };
  const notices = [];
  for (const exception of policy.COPYLEFT_EXCEPTIONS) {
    if (exception.form !== policy.SEPARATE_FILE.form) continue;
    const engine = engines[exception.engine];
    if (!engine) {
      problems.push(
        `${exception.name}: no engine "${exception.engine}" in third-party/engines.json.`,
      );
      continue;
    }
    const pkg = engine.packages[0];
    const folder = exception.served.replace(/^vendor\//, '').replace(/\/$/, '');
    const files = exception.files.map((file) => {
      const vendorPath = file.replace(/^vendor\//, '');
      const bytes = byPath.get(vendorPath)?.read();
      return {
        ...link(`/${file}`, vendorPath),
        bytes: bytes?.length ?? 0,
        sha256: bytes ? sha256(bytes) : '',
      };
    });
    const extra = (pkg.extraTexts ?? []).map((text) => link(text.as, `${folder}/${text.as}`));
    const libraries = engine.components
      .filter((component) => component.copyleft)
      .map((component) => {
        const copyright = exception.copyright.filter((entry) => entry.component === component.id);
        if (copyright.length === 0) {
          problems.push(
            `${exception.name}: no copyright notice is recorded for ${component.name}.`,
          );
        }
        return {
          name: component.name,
          version: component.version,
          license: component.license,
          copyright: copyright.map((entry) => ({
            notice: entry.notice,
            label: entry.file,
            href: fileUrl(component.repository, component.commit, entry.file),
          })),
          source: {
            label: shortSource(component.repository, component.commit),
            href: treeUrl(component.repository, component.commit),
            commit: component.commit,
            basis: describeRef(component),
          },
          texts: [
            ...(component.texts ?? []).map((raw) => {
              const { file } = textEntry(raw);
              return link(file, `${folder}/third-party/${component.id}/${file}`);
            }),
            ...extra,
          ],
        };
      });
    notices.push({
      id: exception.engine,
      title: engine.title,
      condition: exception.condition,
      files,
      libraries,
      sourceRecord: link('SOURCE.txt', `${folder}/SOURCE.txt`),
      build: {
        label: shortSource(pkg.repository ?? engine.build.repository, pkg.commit),
        href: treeUrl(pkg.repository ?? engine.build.repository, pkg.commit),
        commit: pkg.commit,
        basis: `${pkg.name} ${pkg.version}`,
      },
    });
  }
  return { notices, problems };
}

/**
 * The copies of other projects that an installed package carries into the
 * browser, from third-party/bundled.json: one notice file per copy, and what
 * the page shows. The record holds for one version of the carrier only.
 */
export function buildBundledNotices(packages, bundled = readBundled(), policy = defaultPolicy) {
  const problems = [];
  const files = new Map();
  const groups = [];
  for (const [carrier, record] of Object.entries(bundled)) {
    const entry = packages.find((pkg) => pkg.name === carrier);
    if (!entry) {
      problems.push(`third-party/bundled.json describes ${carrier}, which is not installed.`);
      continue;
    }
    if (entry.version !== record.version) {
      problems.push(
        `third-party/bundled.json describes what ${carrier} ${record.version} carries into the browser, but ${entry.version} is installed. Check what the new version bundles (third-party/README.md) and update the record.`,
      );
      continue;
    }
    const components = [];
    for (const component of record.components) {
      const tree = parseExpression(component.license);
      if (!tree || !satisfy(tree, (id) => policy.PERMISSIVE_LICENSES.has(id)).ok) {
        problems.push(
          `${component.name} inside ${carrier} is recorded under ${component.license}, which is not on the list of accepted permissive licences.`,
        );
        continue;
      }
      const texts = [
        ...(component.packageTexts ?? []).map((file) => ({
          as: `${carrier}/${file}`,
          path: path.join(entry.dir, file),
        })),
        ...(component.texts ?? []).map((raw) => {
          const { path: upstreamPath, file } = textEntry(raw);
          return {
            as: `${upstreamPath} at ${component.ref}`,
            path: storedTextPath(`${carrier}/${component.id}/${file}`),
          };
        }),
      ];
      const sections = texts.map(
        (text) => `---- ${text.as} ----\n\n${withFinalNewline(decode(readFileSync(text.path)))}`,
      );
      const source = component.repository
        ? {
            label: shortSource(component.repository, component.commit),
            href: treeUrl(component.repository, component.commit),
            commit: component.commit,
            basis: describeRef(component),
          }
        : undefined;
      const fileName = `${noticeFileName(carrier, entry.version).replace(/\.txt$/, '')}__${noticeFileName(component.name, component.version)}`;
      const header = [
        `${component.name} ${component.version}`,
        `License: ${component.license}`,
        `Inside ${carrier} ${entry.version}. ${component.role}`,
        `Version: ${component.versionSource}`,
        `Source: ${source ? `${component.repository}, ${source.basis}, commit ${source.commit}` : homepage(entry.pkg)}`,
      ];
      files.set(fileName, `${header.join('\n')}\n\n${sections.join('\n')}`);
      const credit = sections.map((text) => firstCopyrightLine(text)).find(Boolean);
      components.push({
        name: component.name,
        version: component.version,
        license: component.license,
        ...(credit ? { credit } : {}),
        notice: `/${NOTICES_DIR}/${fileName}`,
        note: component.role,
        ...(source ? { source } : {}),
      });
    }
    groups.push({
      id: carrier,
      title: record.title,
      summary: record.summary,
      carrier: { name: carrier, version: entry.version },
      components,
    });
  }
  return { groups, files, problems };
}

/**
 * Walks the tree, applies the gate and assembles the report.
 *
 * Returns `{ gate, problems, native, report, notices }`: `gate` and `problems`
 * say whether anything blocks publishing; `notices` maps a file name to its
 * text; `report` is the data for the page.
 */
export function buildLicenseReport(root = ROOT, policy = defaultPolicy) {
  const { packages, native } = walkProductionTree(root, policy);
  const engines = readEngines();
  const problems = findTextProblems();

  let plan = [];
  try {
    plan = planVendor();
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }
  const vendorNotices = plan
    .filter((file) => file.to.endsWith('.txt'))
    .map((file) => ({ path: `vendor/${file.to}`, content: file.read().toString('utf8') }));
  const served = new Set(plan.map((file) => file.to));

  const gate = runGate({ packages, engines, vendorNotices }, policy);
  problems.push(...gate.problems);

  const notices = new Map();
  const summaries = [];
  for (const entry of packages) {
    const assessment = gate.assessments.get(`${entry.name}@${entry.version}`);
    if (assessment.status === 'violation') continue;
    const notice = buildPackageNotice(entry, assessment, engines, policy);
    problems.push(...notice.problems);
    notices.set(notice.fileName, notice.text);
    summaries.push(notice.summary);
  }

  const bundled = buildBundledNotices(packages, readBundled(), policy);
  problems.push(...bundled.problems);
  for (const [fileName, text] of bundled.files) notices.set(fileName, text);

  const lgpl =
    plan.length > 0 ? buildLgplNotices(engines, plan, policy) : { notices: [], problems: [] };
  problems.push(...lgpl.problems);

  const engineNotices = [];
  if (plan.length > 0) {
    for (const [id, engine] of Object.entries(engines)) {
      const result = buildEngineNotice(id, engine, served);
      problems.push(...result.problems);
      engineNotices.push(result.notice);
    }
  }

  const rule = '='.repeat(78);
  const combined = [
    'Third-party notices',
    '',
    'The license and notice texts of every package this site is built from, and of',
    'the copies of other projects that Next.js bundles into the pages, one after',
    'another. The engines served under /vendor/ carry their own license files',
    'beside them, listed at the end.',
    '',
    ...[...notices.values()].flatMap((text) => [rule, '', text]),
    rule,
    '',
    'Files served beside the engines under /vendor/',
    '',
    ...plan.filter((file) => file.to.endsWith('.txt')).map((file) => `/vendor/${file.to}`),
    '',
  ].join('\n');
  notices.set(ALL_NOTICES_FILE, combined);

  const counts = new Map();
  for (const summary of summaries)
    counts.set(summary.license, (counts.get(summary.license) ?? 0) + 1);

  const report = {
    counts: [...counts]
      .map(([license, count]) => ({ license, packages: count }))
      .sort((a, b) => b.packages - a.packages || (a.license < b.license ? -1 : 1)),
    packages: summaries,
    fontsAndIcons: [...policy.FONTS_AND_ICONS]
      .filter(([name]) => summaries.some((summary) => summary.name === name))
      .map(([name, summary]) => ({ name, summary })),
    engines: engineNotices,
    lgpl: lgpl.notices,
    bundled: bundled.groups,
    allNotices: {
      href: `/${NOTICES_DIR}/${ALL_NOTICES_FILE}`,
      bytes: Buffer.byteLength(combined),
    },
    manifest: { href: `/vendor/${SERVED_MANIFEST}`, files: plan.length },
  };

  return { gate, problems, native, report, notices };
}
