import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

const IPV4_EXAMPLE = code`10.20.0.0/16`;
const IPV6_EXAMPLE = code`2001:db8:1234::/48`;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  kind: field.segmented(s.kind, { ipv4: s.ipv4, ipv6: s.ipv6, mac: s.mac }, 'ipv4'),
  ipv4Scope: field.select(
    s.ipv4Scope,
    {
      any: s.ipv4Any,
      public: s.ipv4Public,
      private: s.ipv4Private,
      documentation: s.ipv4Documentation,
      cidr: s.cidr,
    },
    'private',
    { when: (v) => v.kind === 'ipv4' },
  ),
  ipv4Cidr: field.text(s.ipv4Cidr, IPV4_EXAMPLE, {
    mono: true,
    maxLength: 64,
    placeholder: IPV4_EXAMPLE,
    help: s.ipv4CidrHelp,
    when: (v) => v.kind === 'ipv4' && v.ipv4Scope === 'cidr',
  }),
  usableOnly: field.toggle(s.usableOnly, true, {
    help: s.usableOnlyHelp,
    when: (v) => v.kind === 'ipv4' && v.ipv4Scope === 'cidr',
  }),
  ipv6Scope: field.select(
    s.ipv6Scope,
    {
      global: s.ipv6Global,
      uniqueLocal: s.ipv6UniqueLocal,
      documentation: s.ipv6Documentation,
      cidr: s.cidr,
    },
    'documentation',
    { when: (v) => v.kind === 'ipv6' },
  ),
  ipv6Cidr: field.text(s.ipv6Cidr, IPV6_EXAMPLE, {
    mono: true,
    maxLength: 64,
    placeholder: IPV6_EXAMPLE,
    help: s.ipv6CidrHelp,
    when: (v) => v.kind === 'ipv6' && v.ipv6Scope === 'cidr',
  }),
  ipv6Style: field.segmented(
    s.ipv6Style,
    { compressed: s.compressed, expanded: s.expanded },
    'compressed',
    { when: (v) => v.kind === 'ipv6' },
  ),
  appendPrefix: field.toggle(s.appendPrefix, false, {
    help: s.appendPrefixHelp,
    when: (v) =>
      (v.kind === 'ipv4' && v.ipv4Scope === 'cidr') ||
      (v.kind === 'ipv6' && v.ipv6Scope === 'cidr'),
  }),
  macType: field.segmented(s.macType, { local: s.macLocal, universal: s.macUniversal }, 'local', {
    help: s.macTypeHelp,
    when: (v) => v.kind === 'mac',
  }),
  macStyle: field.select(
    s.macStyle,
    { colon: s.macColon, hyphen: s.macHyphen, dot: s.macDot, bare: s.macBare },
    'colon',
    { when: (v) => v.kind === 'mac' },
  ),
  uppercase: field.toggle(s.uppercase, false, { when: (v) => v.kind !== 'ipv4' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
