import { code, defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('security/suspicious-url-analyzer', {
  inputLabel: 'Link to check',
  inputPlaceholder: 'Paste a link, for example from an email or a text message',
  sample: 'http://www.example.com.account-verify.example.net/login?next=https://example.org/',
  result: 'Analysis',
  emptyHint:
    'Paste a link to see the warning signs in how it is written. The link is read as text and never opened.',
  notALink: 'This cannot be read as a link.',
  notALinkDetail:
    'A link looks like https://example.com/page. Check for spaces in the address or characters that do not belong.',
  enterALink: 'Paste a link to check.',

  // Summary
  noSigns: 'No warning signs found in how this link is written. That alone does not make it safe.',
  signsFound: (count: number, high: number) =>
    high > 0
      ? `${plural(count, { one: '1 warning sign', other: `${count} warning signs` })} found, ${high} of them serious.`
      : `${plural(count, { one: '1 warning sign', other: `${count} warning signs` })} found, none of them serious on its own.`,
  onlyNotes: 'No warning signs found; see the notes below. That alone does not make the link safe.',

  // Sections
  findingsTitle: 'What was found',
  linkTitle: 'How the link reads',
  address: 'Address as pasted',
  scheme: 'Scheme',
  host: 'Host',
  hostUnicode: 'Host, decoded',
  registrable: 'Site (estimated)',
  registrableHint: 'Estimated from the last parts of the name; not checked against a suffix list.',
  subdomains: 'Subdomains',
  noSubdomains: 'None',
  port: 'Port',
  path: 'Path and query',
  shortened: (shown: string, total: string) => `${shown}… (${total} characters in all)`,
  escape: (hex: string) => code`⟨U+${hex}⟩`,
  caveat:
    'These checks are heuristics about how the link is written. A link with no warning signs can still lead to a harmful page: this tool cannot know who runs a site, its reputation, or where a short link or redirect really leads, and it never opens the link to find out.',

  // Severities
  high: 'High risk',
  medium: 'Caution',
  low: 'Minor',
  info: 'Note',

  // Findings
  bidiTitle: 'Hidden direction controls',
  bidiDetail: (count: number) =>
    `The link contains ${plural(count, { one: 'an invisible character', other: `${count} invisible characters` })} that reverse or reorder how text is displayed, so the address on screen may not be the address the link goes to. They are shown here as ⟨U+…⟩.`,
  invisibleTitle: 'Invisible characters',
  invisibleDetail: (count: number) =>
    `The link contains ${plural(count, { one: 'a zero-width or invisible character', other: `${count} zero-width or invisible characters` })}. They can make two different addresses look identical. They are shown here as ⟨U+…⟩.`,
  controlTitle: 'Control characters',
  controlDetail: (count: number) =>
    `The link contains ${plural(count, { one: 'a control character', other: `${count} control characters` })}, such as a null byte, which have no place in an address and are used to confuse filters. They are shown here as ⟨U+…⟩.`,
  breaksTitle: 'Line breaks or tabs inside the link',
  breaksDetail:
    'Browsers silently remove line breaks and tabs from a link, which can hide a word such as a scheme or a domain split across lines. The link was read with them removed, as a browser would.',
  noSchemeTitle: 'No scheme',
  noSchemeDetail:
    'The text does not start with http:// or https://, so it was read as a web address starting with https://. An app may treat it differently.',
  scriptSchemeTitle: 'Runs a script',
  scriptSchemeDetail: (scheme: string) =>
    `This is a ${scheme}: link. Opening it runs code in the page it is opened from instead of going to a website. Ordinary links never need this.`,
  dataSchemeTitle: 'Carries its own content',
  dataSchemeDetail:
    'This is a data: link. The page or file it opens is packed inside the link itself, so it comes from no website at all and can imitate any page.',
  fileSchemeTitle: 'Opens a file',
  fileSchemeDetail:
    'This is a file: link. It points at a file on a computer or a network share rather than a website.',
  otherSchemeTitle: 'Not a web link',
  otherSchemeDetail: (scheme: string) =>
    `This link uses the ${scheme}: scheme, so it opens an app or another kind of resource rather than a web page. Only the characters in it were checked.`,
  plainHttpTitle: 'Not encrypted',
  plainHttpDetail:
    'The link starts with http://, so the page and anything typed into it travel unencrypted. Sign-in and payment pages use https://.',
  userinfoTitle: 'Text before @',
  userinfoDetail: (before: string, host: string) =>
    `Everything before the @ in the address is a user name, not the site. “${before}” is ignored when choosing where to go: the link really goes to ${host}.`,
  ipHostTitle: 'An IP address instead of a name',
  ipHostDetail: (address: string) =>
    `The link goes to the numeric address ${address} rather than a domain name. Real organisations almost always use names.`,
  ipHostKind: (address: string, kind: string) =>
    `The link goes to the numeric address ${address} (${kind}) rather than a domain name. Real organisations almost always use names.`,
  ipDisguisedTitle: 'A disguised IP address',
  ipDisguisedDetail: (written: string, form: string, address: string) =>
    `The host “${written}” is ${form}, which browsers read as the address ${address}. Writing an address this way only serves to hide it.`,
  formInteger: 'a single number',
  formHex: 'written in hexadecimal',
  formOctal: 'written with octal parts (leading zeros)',
  formShort: 'written with fewer than four parts',
  ipv6HostTitle: 'An IPv6 address instead of a name',
  ipv6HostDetail: (address: string) =>
    `The link goes to the numeric address ${address} rather than a domain name. Real organisations almost always use names.`,
  zoneIdTitle: 'IPv6 zone id',
  zoneIdDetail:
    'The address names a network interface after %. That only means something on the local network, and browsers refuse such links. The link was read without it.',
  percentHostTitle: 'Encoded characters in the host',
  percentHostDetail: (written: string, decoded: string) =>
    `The host is written with percent-encoding (“${written}”), which browsers decode to “${decoded}”. Real links have no reason to encode a domain name.`,
  punycodeTitle: 'International name (xn--)',
  punycodeDetail: (label: string, decoded: string) =>
    `“${label}” is the encoded form of “${decoded}”. International names are legitimate, but they are also used to imitate familiar names with letters from other alphabets.`,
  badPunycodeTitle: 'Broken international name',
  badPunycodeDetail: (label: string) =>
    `“${label}” starts with xn-- but does not decode to a valid name. Nothing legitimate produces this.`,
  lookalikeTitle: 'Lookalike letters',
  lookalikeDetail: (decoded: string, reads: string, letters: string) =>
    `“${decoded}” reads as “${reads}” but is spelled with ${letters}. A familiar-looking name made of different letters is a classic imitation.`,
  lookalikeLetter: (letter: string, hex: string, script: string) =>
    `${letter} (U+${hex}, ${script})`,
  listJoin: ', ',
  mixedScriptsTitle: 'Mixed alphabets in one name',
  mixedScriptsDetail: (label: string, scripts: string) =>
    `“${label}” mixes letters from ${scripts}. Real names rarely do; imitations often slip one foreign letter into a familiar word.`,
  scriptsJoin: (first: string, last: string) => `${first} and ${last}`,
  domainInSubdomainTitle: 'Another site’s name in front',
  domainInSubdomainDetail: (shown: string, site: string) =>
    `“${shown}” appears at the start of the address, but it is only a subdomain: the site is ${site}. Putting a familiar name first is a common way to borrow its look.`,
  domainInPathTitle: 'Another address inside the link',
  domainInPathDetail: (found: string) =>
    `The path or query mentions “${found}”. That can be harmless, but it is also how links borrow a familiar name, or pass you on to another site after the first one.`,
  manySubdomainsTitle: 'Many subdomains',
  manySubdomainsDetail: (count: number, site: string) =>
    `The host has ${count} levels of subdomain in front of ${site}. Long chains of names push the real site out of view, especially on a phone.`,
  portTitle: 'Unusual port',
  portDetail: (port: string) =>
    `The link names port ${port}. Ordinary websites use the default ports, so the address does not need one.`,
  shortenerTitle: 'Link shortener',
  shortenerDetail: (host: string) =>
    `${host} is a link-shortening service. The real destination is hidden until the link is opened, so nothing about it can be checked here.`,
  shortLinkTitle: 'Looks like a short link',
  shortLinkDetail:
    'A very short name followed by a short code is the usual shape of a shortened link, whose real destination is hidden until it is opened.',
  wordsTitle: 'Words used to win trust',
  wordsDetail: (words: string) =>
    `The host contains ${words}. Words like these are common in imitation addresses, though they also appear in real ones.`,
  quoted: (word: string) => `“${word}”`,
  executableTitle: 'Leads to a program file',
  executableDetail: (name: string) =>
    `The path ends in “${name}”, a file type that runs as a program or installs one. Opening it downloads software rather than a page.`,
  longTitle: 'Very long link',
  longDetail: (length: string) =>
    `The link is ${length} characters long. Long links are hard to read in full, and the part that matters can be pushed out of sight.`,

  // Script names
  scriptLatin: 'Latin',
  scriptCyrillic: 'Cyrillic',
  scriptGreek: 'Greek',
  scriptArmenian: 'Armenian',
  scriptGeorgian: 'Georgian',
  scriptHebrew: 'Hebrew',
  scriptArabic: 'Arabic',
  scriptDevanagari: 'Devanagari',
  scriptBengali: 'Bengali',
  scriptTamil: 'Tamil',
  scriptThai: 'Thai',
  scriptHan: 'Han',
  scriptHiragana: 'Hiragana',
  scriptKatakana: 'Katakana',
  scriptHangul: 'Hangul',
  scriptCherokee: 'Cherokee',
  scriptEthiopic: 'Ethiopic',
  scriptOther: 'another script',
});
