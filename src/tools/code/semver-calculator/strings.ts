import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/semver-calculator', {
  task: 'Task',
  compare: 'Compare',
  bump: 'Bump',
  range: 'Range',
  parse: 'Parse',
  firstVersion: 'First version',
  secondVersion: 'Second version',
  version: 'Version',
  releaseType: 'Release type',
  major: 'Major',
  minor: 'Minor',
  patch: 'Patch',
  premajor: 'Pre-major',
  preminor: 'Pre-minor',
  prepatch: 'Pre-patch',
  prerelease: 'Prerelease',
  preid: 'Prerelease label',
  preidPlaceholder: 'beta',
  preidHelp: 'Optional, such as alpha, beta or rc. Used by the pre- release types.',
  rangeLabel: 'Range',
  rangeHelp: 'npm syntax: ^1.2.0, ~1.4, >=2 <3, 1.x || 2.x, 1.0.0 - 1.5.0.',
  versionsToTest: 'Versions to test',
  versionsHelp: 'One per line, up to 1,000.',
  formTitle: 'Versions',
  resultTitle: 'Result',

  // Errors
  enterAVersion: 'Enter a version.',
  tooLong: (max: number) => `A version can be at most ${max} characters long.`,
  notAVersion: (text: string) => `“${text}” is not a valid semantic version.`,
  expectedShape:
    'A version is three numbers separated by dots, such as 1.4.2, optionally followed by -prerelease and +build parts.',
  leadingZero: (part: string) =>
    `The ${part} number has a leading zero, which semantic versioning does not allow.`,
  tooLarge: (part: string) =>
    `The ${part} number is larger than 9,007,199,254,740,991, the most npm accepts.`,
  emptyIdentifier: (part: string) =>
    `The ${part} part has an empty identifier (two dots in a row, or a dot at an end).`,
  badIdentifierChar: (part: string, identifier: string) =>
    `The ${part} identifier “${identifier}” may contain only letters, digits and hyphens.`,
  prereleaseLeadingZero: (identifier: string) =>
    `The prerelease identifier “${identifier}” is a number with a leading zero, which is not allowed.`,
  partMajor: 'major',
  partMinor: 'minor',
  partPatch: 'patch',
  partPrerelease: 'prerelease',
  partBuild: 'build',
  badPreid: (preid: string) =>
    `“${preid}” cannot be used as a prerelease label: use letters, digits, hyphens and dots.`,
  enterARange: 'Enter a range.',
  rangeTooLong: (max: number) => `A range can be at most ${max} characters long.`,
  notARange: (part: string) => `“${part}” is not something a version range can contain.`,
  rangeShape:
    'A range is made of comparators such as >=1.2.0, a caret or tilde range such as ^1.2.0, an x-range such as 1.x, or a hyphen range such as 1.0.0 - 2.0.0, joined with spaces (and) or || (or).',
  tooManyVersions: (max: number) => `Test at most ${max} versions at once.`,

  // Compare
  isLower: (a: string, b: string) => `${a} is lower than ${b}`,
  isHigher: (a: string, b: string) => `${a} is higher than ${b}`,
  isEqual: (a: string, b: string) => `${a} and ${b} have the same precedence`,
  order: 'Order',
  changeType: 'Change type',
  changeTypeHint: 'The release type that would take the lower version to the higher one.',
  none: 'None',
  higher: 'Higher',
  lower: 'Lower',
  buildIgnored:
    'The versions differ only in build metadata (after +), which semantic versioning ignores when ordering versions.',
  sorted: 'Lowest to highest',

  // Bump
  bumpedTo: (from: string, to: string, type: string) => `${type}: ${from} becomes ${to}`,
  next: 'Next version',
  everyBump: 'Every release type',
  releaseTypeColumn: 'Release type',
  resultColumn: 'Result',
  buildDropped: 'Build metadata is dropped when a version is bumped, as npm does.',

  // Range
  matchesSome: (matched: number, total: number) =>
    `${matched} of ${pluralize(total, 'version')} ${total === 1 ? 'satisfies' : 'satisfy'} the range`,
  normalised: 'Means',
  normalisedHint: 'The range rewritten as plain comparators; each line is one alternative.',
  anyVersion: 'any version',
  highestMatch: 'Highest match',
  lowestMatch: 'Lowest match',
  noMatch: 'No match',
  versionColumn: 'Version',
  satisfiesColumn: 'Satisfies',
  yes: 'Yes',
  no: 'No',
  invalid: (reason: string) => `Not valid: ${reason}`,
  enterVersionsToTest: 'Enter one or more versions to test against the range.',
  prereleaseRule:
    'As in npm, a prerelease such as 1.3.0-beta.1 satisfies a range only when a comparator in the same alternative names a prerelease of 1.3.0 itself.',

  // Parse
  validVersion: (version: string) => `${version} is a valid semantic version`,
  normalisedVersion: 'Normalised',
  prereleaseIds: 'Prerelease',
  buildMetadata: 'Build metadata',
  stability: 'Stability',
  stable: 'Stable release',
  isPrerelease: 'Prerelease (lower precedence than the release)',
  initialDevelopment: 'Initial development (0.y.z): anything may change',
  identifiers: 'Identifiers',
  identifierColumn: 'Identifier',
  partColumn: 'Part',
  kindColumn: 'Kind',
  numeric: 'Numeric',
  alphanumeric: 'Alphanumeric',
  prefixRemoved: 'The leading “v” or “=” was removed; it is not part of the version.',
  emptyPart: 'none',
});
