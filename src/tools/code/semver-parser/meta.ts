import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'semver-parser',
  category: 'code',
  title: 'Semver Parser & Validator',
  description:
    'Check whether a version string is valid semver and see its major, minor, patch, prerelease and build parts.',
  intro:
    'Paste a version such as v3.0.0-rc.2+build.20261204 to find out whether it is a valid Semantic Versioning 2.0.0 string and how it breaks down: the three release numbers, each prerelease identifier, and any build metadata.\n\nWhen a version is invalid you get the precise reason, such as a leading zero in the minor number, an empty identifier or a character that is not allowed, rather than a bare “invalid”. The page also says whether the version is a stable release, a prerelease, or still in 0.y.z initial development.',
  keywords: [
    'validate version',
    'version string',
    'semantic version',
    'prerelease identifier',
    'build metadata',
    'version regex',
    'is valid semver',
    'split version',
  ],
  faq: [
    {
      q: 'What makes a version string invalid?',
      a: 'It needs exactly three dot-separated numbers without leading zeros. A prerelease after - and build metadata after + are made of dot-separated identifiers of ASCII letters, digits and hyphens, none empty, and a purely numeric prerelease identifier may not start with 0.',
    },
    {
      q: 'Is the v in v1.2.3 part of the version?',
      a: 'No. It is a common tag prefix, so it is accepted and removed, and the page notes that it did so. The normalised form shown is the version without it.',
    },
    {
      q: 'Why are numeric and alphanumeric identifiers listed separately?',
      a: 'They sort differently: numeric prerelease identifiers compare as numbers, so beta.11 comes after beta.2, while alphanumeric ones compare as ASCII text, and any numeric identifier ranks below any alphanumeric one.',
    },
  ],
  preset: { of: 'code/semver-calculator', values: { mode: 'parse' } },
});
