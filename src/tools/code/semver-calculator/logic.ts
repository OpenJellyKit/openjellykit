import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { Inputs } from './options';
import {
  changeType,
  compare,
  formatFull,
  formatRange,
  formatVersion,
  increment,
  parseRange,
  parseVersion,
  RELEASE_TYPES,
  satisfies,
  stripPrefix,
  type ChangeType,
  type ReleaseType,
  type SemVer,
} from './semver';
import { s } from './strings';

export const MAX_TEST_VERSIONS = 1000;

const RELEASE_LABELS: Record<ReleaseType, string> = {
  major: s.major,
  minor: s.minor,
  patch: s.patch,
  premajor: s.premajor,
  preminor: s.preminor,
  prepatch: s.prepatch,
  prerelease: s.prerelease,
};

export function releaseLabel(type: ChangeType | null): string {
  return type === null ? s.none : RELEASE_LABELS[type];
}

export function compareReadout(firstText: string, secondText: string): Readout {
  const a = parseVersion(firstText);
  const b = parseVersion(secondText);
  const order = compare(a, b);
  const af = formatFull(a);
  const bf = formatFull(b);
  const summary =
    order < 0 ? s.isLower(af, bf) : order > 0 ? s.isHigher(af, bf) : s.isEqual(af, bf);
  const [low, high] = order <= 0 ? [af, bf] : [bf, af];
  const sections: Readout['sections'] = [
    {
      kind: 'stats',
      stats: [
        { label: s.order, value: order < 0 ? '<' : order > 0 ? '>' : '=' },
        { label: s.changeType, value: releaseLabel(changeType(a, b)), hint: s.changeTypeHint },
      ],
    },
    {
      kind: 'rows',
      title: s.sorted,
      rows: [
        { label: s.lower, value: low, mono: true, copy: true },
        { label: s.higher, value: high, mono: true, copy: true },
      ],
    },
  ];
  if (order === 0 && af !== bf) sections.push({ kind: 'note', tone: 'info', text: s.buildIgnored });
  return { summary: { tone: 'info', text: summary }, sections };
}

export function bumpReadout(versionText: string, type: ReleaseType, preid: string): Readout {
  const version = parseVersion(versionText);
  const result = formatVersion(increment(version, type, preid));
  const from = formatFull(version);
  const sections: Readout['sections'] = [
    { kind: 'stats', stats: [{ label: s.next, value: result }] },
    {
      kind: 'table',
      title: s.everyBump,
      columns: [s.releaseTypeColumn, s.resultColumn],
      rows: RELEASE_TYPES.map((t) => [
        RELEASE_LABELS[t],
        formatVersion(increment(version, t, preid)),
      ]),
    },
  ];
  if (version.build.length) sections.push({ kind: 'note', tone: 'info', text: s.buildDropped });
  return {
    summary: { tone: 'ok', text: s.bumpedTo(from, result, RELEASE_LABELS[type]) },
    sections,
  };
}

export function rangeReadout(rangeText: string, versionsText: string): Readout {
  const range = parseRange(rangeText);
  const lines = versionsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > MAX_TEST_VERSIONS) throw new ToolError(s.tooManyVersions(MAX_TEST_VERSIONS));
  const means = formatRange(range)
    .map((alt) => (alt === '*' ? s.anyVersion : alt))
    .join('\n');
  const sections: Readout['sections'] = [];
  const rows: string[][] = [];
  const matched: SemVer[] = [];
  for (const line of lines) {
    let version: SemVer;
    try {
      version = parseVersion(line);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      rows.push([line, s.invalid(error.message)]);
      continue;
    }
    const ok = satisfies(version, range);
    if (ok) matched.push(version);
    rows.push([line, ok ? s.yes : s.no]);
  }
  matched.sort(compare);
  const lowest = matched[0];
  const highest = matched[matched.length - 1];
  if (lines.length) {
    sections.push({
      kind: 'stats',
      stats: [
        { label: s.highestMatch, value: highest ? formatFull(highest) : s.noMatch },
        { label: s.lowestMatch, value: lowest ? formatFull(lowest) : s.noMatch },
      ],
    });
  }
  sections.push({ kind: 'code', title: s.normalised, text: means, wrap: true });
  if (lines.length) {
    sections.push({
      kind: 'table',
      columns: [s.versionColumn, s.satisfiesColumn],
      rows,
    });
  } else {
    sections.push({ kind: 'note', tone: 'info', text: s.enterVersionsToTest });
  }
  if (lines.some((line) => line.includes('-'))) {
    sections.push({ kind: 'note', tone: 'info', text: s.prereleaseRule });
  }
  if (!lines.length) return { sections };
  return {
    summary: {
      tone: matched.length ? 'ok' : 'warn',
      text: s.matchesSome(matched.length, lines.length),
    },
    sections,
  };
}

export function parseReadout(text: string): Readout {
  const version = parseVersion(text);
  const { stripped } = stripPrefix(text);
  const pre = version.prerelease;
  const rows: ReadoutRow[] = [
    { label: s.normalisedVersion, value: formatFull(version), mono: true, copy: true },
    { label: s.major, value: String(version.major), mono: true },
    { label: s.minor, value: String(version.minor), mono: true },
    { label: s.patch, value: String(version.patch), mono: true },
    { label: s.prereleaseIds, value: pre.length ? pre.join('.') : s.emptyPart, mono: true },
    {
      label: s.buildMetadata,
      value: version.build.length ? version.build.join('.') : s.emptyPart,
      mono: true,
    },
    {
      label: s.stability,
      value: pre.length ? s.isPrerelease : version.major === 0 ? s.initialDevelopment : s.stable,
      tone: pre.length || version.major === 0 ? 'warn' : 'ok',
    },
  ];
  const sections: Readout['sections'] = [{ kind: 'rows', rows }];
  const ids = [
    ...pre.map((id) => [
      String(id),
      s.prereleaseIds,
      typeof id === 'number' || /^\d+$/.test(id) ? s.numeric : s.alphanumeric,
    ]),
    ...version.build.map((id) => [
      id,
      s.buildMetadata,
      /^\d+$/.test(id) ? s.numeric : s.alphanumeric,
    ]),
  ];
  if (ids.length) {
    sections.push({
      kind: 'table',
      title: s.identifiers,
      columns: [s.identifierColumn, s.partColumn, s.kindColumn],
      rows: ids,
    });
  }
  if (stripped) sections.push({ kind: 'note', tone: 'info', text: s.prefixRemoved });
  return {
    summary: { tone: 'ok', text: s.validVersion(formatFull(version)) },
    sections,
  };
}

export function calculate(values: Inputs): Readout {
  switch (values.mode) {
    case 'compare':
      return compareReadout(values.first, values.second);
    case 'bump':
      return bumpReadout(values.bumpVersion, values.release, values.preid);
    case 'range':
      return rangeReadout(values.range, values.versions);
    case 'parse':
      return parseReadout(values.parseVersion);
  }
}
