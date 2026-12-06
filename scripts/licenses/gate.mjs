/**
 * The licence gate: applies scripts/licenses/policy.mjs to the installed
 * dependency tree and to the engine files placed in public/vendor/.
 *
 * Everything here is a pure function of its arguments so that the rules can be
 * tested with made-up packages. scripts/generate-licenses.mjs feeds it the
 * real tree.
 */
import * as defaultPolicy from './policy.mjs';
import { declaredLicense, parseExpression, satisfy } from './spdx.mjs';

const HOW_TO_PROCEED = `What to do
  1. Prefer a different package. Anything under MIT, ISC, BSD, Apache-2.0 or
     another licence listed in scripts/licenses/policy.mjs passes as it is.
  2. If nothing else will do, do not work around this check. Report the
     package and what it is needed for; adding a dependency is done once, on
     the main branch, by a maintainer.
  3. A copyleft component (GPL, LGPL, AGPL, MPL and similar) can only ship as
     a named entry in COPYLEFT_EXCEPTIONS in scripts/licenses/policy.mjs. That
     is a maintainer decision, is recorded for one exact version, and
     requires the component to be served as separate files with its licence
     text and source references, never bundled into the site's own code.
     An LGPL library may ship in one form only, SEPARATE_FILE in the same
     file: its own unmodified file, loaded by URL at run time. GPL, AGPL and
     MPL code is not shipped in any form.
  4. If the package's licence field is simply malformed, record the correct
     licence and the evidence for it in LICENSE_CORRECTIONS in the same file.
  Full rules: docs/DEPENDENCIES.md, section "Licences".`;

/**
 * Decides how one installed package stands against the policy.
 *
 * Returns `{ declared, license, elected, status, exception?, correction?, problem? }`
 * where `status` is "permissive", "exception" or "violation", `license` is the
 * expression after any recorded correction, and `elected` lists the licences
 * that apply once a choice between alternatives has been made.
 */
export function assessPackage(entry, policy = defaultPolicy) {
  const declared = declaredLicense(entry.pkg);
  const correction = policy.LICENSE_CORRECTIONS.find(
    (item) => item.name === entry.name && item.declared === declared,
  );
  const license = correction?.license ?? declared;
  const base = { declared, license, elected: [], correction };

  const exception = policy.COPYLEFT_EXCEPTIONS.find(
    (item) => item.kind === 'package' && item.name === entry.name,
  );
  if (exception) {
    if (exception.version !== entry.version) {
      return {
        ...base,
        status: 'violation',
        problem: `The exception recorded for it covers version ${exception.version} only, and ${entry.version} is installed. The source references must be checked again for the new version before the exception is updated.`,
      };
    }
    if (exception.license !== license) {
      return {
        ...base,
        status: 'violation',
        problem: `The exception was recorded for the licence ${exception.license}, but the package now declares ${license || 'none'}.`,
      };
    }
    return { ...base, elected: [license], status: 'exception', exception };
  }

  if (!license) {
    return {
      ...base,
      status: 'violation',
      problem: 'Its package.json declares no licence, so it cannot be shown to be permissive.',
    };
  }
  const tree = parseExpression(license);
  if (!tree) {
    return {
      ...base,
      status: 'violation',
      problem: `Its licence field, "${license}", is not an SPDX licence expression.`,
    };
  }
  const result = satisfy(tree, (id) => policy.PERMISSIVE_LICENSES.has(id));
  if (!result.ok) {
    const names = result.rejected.join(', ');
    return {
      ...base,
      status: 'violation',
      problem: `${names} ${result.rejected.length === 1 ? 'is' : 'are'} not on the list of accepted permissive licences.`,
    };
  }
  return { ...base, elected: result.elected, status: 'permissive' };
}

/**
 * What the LGPL separate-file policy (SEPARATE_FILE in policy.mjs) asks of
 * one exception: an LGPL licence and no other, the rule's condition word for
 * word, the served files that hold the library, and its copyright notices.
 * Any LGPL exception must take this form. Whether the files really stay out of
 * the bundles is checked where that can be seen: imports in
 * scripts/licenses/licenses.test.mjs, built chunks in separate-files.mjs.
 */
export function separateFileProblems(exception, engine, installed, policy = defaultPolicy) {
  const rule = policy.SEPARATE_FILE ?? defaultPolicy.SEPARATE_FILE;
  const lgpl = /^LGPL-/.test(exception.license);
  if (exception.form === undefined) {
    return lgpl
      ? [
          `${exception.name} is under ${exception.license}, and the LGPL may only ship as a separate file: give its entry in COPYLEFT_EXCEPTIONS form: '${rule.form}' and what that form asks for.`,
        ]
      : [];
  }
  if (exception.form !== rule.form) {
    return [`${exception.name}: COPYLEFT_EXCEPTIONS knows no form "${exception.form}".`];
  }
  const problems = [];
  if (!rule.licenses.test(exception.license)) {
    problems.push(
      `${exception.name}: the separate-file form is for the GNU LGPL only, and ${exception.license} is not the LGPL. GPL, AGPL and MPL are not allowed in any form.`,
    );
  }
  if (exception.condition !== rule.condition) {
    problems.push(
      `${exception.name}: its condition must read "${rule.condition}" word for word, as the separate-file policy requires.`,
    );
  }
  const files = exception.files ?? [];
  if (files.length === 0) {
    problems.push(`${exception.name}: name the served files that hold it in "files".`);
  }
  for (const file of files) {
    if (!file.startsWith(exception.served) || file.endsWith('/')) {
      problems.push(`${exception.name}: ${file} is not a file inside ${exception.served}.`);
    }
  }
  const copyright = exception.copyright ?? [];
  if (copyright.length === 0) {
    problems.push(`${exception.name}: record its copyright notice in "copyright".`);
  }
  for (const entry of copyright) {
    const component = engine?.components.find((item) => item.id === entry.component);
    if (!component?.repository || !entry.notice || !entry.file) {
      problems.push(
        `${exception.name}: each copyright entry needs a notice, the file it was read from, and a component of the "${exception.engine}" engine with a source repository.`,
      );
    }
  }
  if (exception.kind === 'bundled') {
    if (installed(exception.within).length === 0) {
      problems.push(
        `${exception.name}: the package it comes in, ${exception.within}, is not installed.`,
      );
    } else if (!engine?.packages.some((pkg) => pkg.name === exception.within)) {
      problems.push(
        `${exception.name}: third-party/engines.json does not list ${exception.within} as a package of the "${exception.engine}" engine.`,
      );
    }
  }
  return problems;
}

/**
 * The title block of a complete licence text. The patterns are case-sensitive
 * on purpose: the texts print their title in capitals followed by the version,
 * while a sentence that merely mentions a licence ("compatible with the GNU
 * General Public License version 3") does not.
 */
const COPYLEFT_TEXT = [
  [
    /GNU\s+AFFERO\s+GENERAL\s+PUBLIC\s+LICENSE\s+Version\s+\d/,
    'the GNU Affero General Public License',
  ],
  [
    /GNU\s+(?:LESSER|LIBRARY)\s+GENERAL\s+PUBLIC\s+LICENSE\s+Version\s+\d/,
    'the GNU Lesser General Public License',
  ],
  [/GNU\s+GENERAL\s+PUBLIC\s+LICENSE\s+Version\s+\d/, 'the GNU General Public License'],
  [/^\s*Mozilla Public License Version \d/m, 'the Mozilla Public License'],
  [/^\s*Server Side Public License\s+VERSION \d/m, 'the Server Side Public License'],
];

/** Name of the copyleft licence whose full text `content` contains, or null. */
export function copyleftTextIn(content) {
  const found = COPYLEFT_TEXT.find(([pattern]) => pattern.test(content));
  return found ? found[1] : null;
}

/**
 * Runs every rule and returns the problems found, as messages ready to print.
 *
 * - `packages`: entries from walkProductionTree
 * - `engines`: third-party/engines.json
 * - `vendorNotices`: `{ path, content }` for each text file placed under
 *   public/, with `path` relative to public/ (for example
 *   "vendor/pdfjs/standard_fonts/LICENSE_LIBERATION.txt")
 */
export function runGate({ packages, engines = {}, vendorNotices = [] }, policy = defaultPolicy) {
  const assessments = new Map();
  const violations = [];
  const problems = [];

  for (const entry of packages) {
    const assessment = assessPackage(entry, policy);
    assessments.set(`${entry.name}@${entry.version}`, assessment);
    if (assessment.status === 'violation') violations.push({ entry, assessment });
  }

  const installed = (name) => packages.filter((entry) => entry.name === name);

  for (const correction of policy.LICENSE_CORRECTIONS) {
    const used = installed(correction.name).some(
      (entry) => declaredLicense(entry.pkg) === correction.declared,
    );
    if (!used) {
      problems.push(
        `LICENSE_CORRECTIONS has an entry for ${correction.name} ("${correction.declared}") that no installed package matches. Remove it, or check what the package declares now.`,
      );
    }
  }

  for (const exception of policy.COPYLEFT_EXCEPTIONS) {
    const engine = engines[exception.engine];
    problems.push(...separateFileProblems(exception, engine, installed, policy));
    if (exception.kind === 'package') {
      if (installed(exception.name).length === 0) {
        problems.push(
          `COPYLEFT_EXCEPTIONS still names ${exception.name}, which is no longer installed. Remove the entry.`,
        );
        continue;
      }
      const record = engine?.packages.find((pkg) => pkg.name === exception.name);
      if (!record) {
        problems.push(
          `${exception.name} is a copyleft exception, but third-party/engines.json has no source record for it under "${exception.engine}".`,
        );
      } else if (record.version !== exception.version) {
        problems.push(
          `${exception.name}: the exception covers ${exception.version} but third-party/engines.json describes ${record.version}.`,
        );
      }
    } else {
      const component = engine?.components.find((item) => item.id === exception.component);
      if (!component) {
        problems.push(
          `COPYLEFT_EXCEPTIONS names ${exception.name} inside ${exception.within}, but third-party/engines.json has no component "${exception.component}" under "${exception.engine}".`,
        );
      } else if (
        component.version !== exception.version ||
        component.license !== exception.license
      ) {
        problems.push(
          `${exception.name}: the exception records ${exception.version} under ${exception.license}, but third-party/engines.json says ${component.version} under ${component.license}.`,
        );
      }
    }
  }

  // Copyleft material inside an engine must be traceable to a named exception.
  for (const [engineId, engine] of Object.entries(engines)) {
    const engineIsExcepted = policy.COPYLEFT_EXCEPTIONS.some(
      (item) => item.kind === 'package' && item.engine === engineId,
    );
    for (const component of engine.components) {
      if (!component.copyleft) continue;
      const named = policy.COPYLEFT_EXCEPTIONS.some(
        (item) =>
          item.kind === 'bundled' && item.engine === engineId && item.component === component.id,
      );
      if (!engineIsExcepted && !named) {
        problems.push(
          `${component.name} (${component.license}) is part of the "${engineId}" engine, and no entry in COPYLEFT_EXCEPTIONS covers it.`,
        );
      }
    }
  }

  for (const notice of vendorNotices) {
    const licence = copyleftTextIn(notice.content);
    if (!licence) continue;
    const covered = policy.COPYLEFT_EXCEPTIONS.some((item) => notice.path.startsWith(item.served));
    if (!covered) {
      problems.push(
        `public/${notice.path} contains ${licence}, so something beside it is copyleft, but no entry in COPYLEFT_EXCEPTIONS covers that folder.`,
      );
    }
  }

  return { assessments, violations, problems };
}

/** The message printed when the gate fails. Names each package and its licence. */
export function formatGateFailure({ violations, problems }) {
  const lines = [];
  if (violations.length > 0) {
    lines.push(
      `Licence gate: ${violations.length} ${violations.length === 1 ? 'package' : 'packages'} cannot be shipped to browsers as things stand.`,
      '',
    );
    for (const { entry, assessment } of violations) {
      const via = entry.direct
        ? 'package.json (a direct dependency)'
        : entry.requiredBy.filter((name) => name !== 'package.json').join(', ');
      lines.push(
        `  ${entry.name}@${entry.version}`,
        `    licence:      ${assessment.declared || '(none declared)'}`,
        `    required by:  ${via}`,
        `    problem:      ${assessment.problem}`,
        '',
      );
    }
  }
  if (problems.length > 0) {
    lines.push(
      violations.length > 0 ? 'Also:' : 'Licence gate: the licence records are out of step.',
      '',
    );
    for (const problem of problems) lines.push(`  - ${problem}`);
    lines.push('');
  }
  lines.push(HOW_TO_PROCEED);
  return lines.join('\n');
}
