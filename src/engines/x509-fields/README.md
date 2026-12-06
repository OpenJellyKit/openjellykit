# x509-fields

The pieces of X.509 that certificate and request tools share: PEM armour, distinguished names,
subject alternative names, OID names, fingerprints, serial numbers, public key descriptions, and
signing and verifying with Web Crypto. Import it as `@/engines/x509-fields`.

Framework-free. `pkijs`, `asn1js` and `punycode` load on first use (`loadPki()` shares one load of
the first two with the tools, so their classes are the ones the engine builds with). Messages are
in `strings.ts` under `engines/x509-fields`; every expected failure is a `ToolError`.

Used by `security/csr-generator` and `security/certificate-decoder`.

## PEM and DER

| Export                 | Does                                                                                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `derToPem(der, label)` | `-----BEGIN label-----`, Base64 at 64 characters a line, `-----END label-----`, final newline.                                                                                                        |
| `readPem(text)`        | Every block, in order, as `{ label, der }`. Ignores text around blocks, CRLF, RFC 1421 headers; a mismatched END label is accepted, a missing label is `''`. Throws for no block, no END, bad Base64. |
| `readArmoured(input)`  | Text or bytes: PEM (`format: 'pem'`), bare Base64 (`'base64'`) or raw DER (`'der'`, also when truncated). `{ format, blocks }`. Throws for empty input or anything else.                              |
| `MAX_PEM_BLOCKS`       | 1000; more is refused.                                                                                                                                                                                |

## Distinguished names

A name is an ordered `NameAttribute[]`: `{ type, value, encoded?, sameRdn? }`, where `type` is a short name
(`CN`, `O`, `OU`, `L`, `ST`, `C`, `emailAddress`, `serialNumber`, `DC`, `UID`, `STREET`…) or a dotted
OID for a field the table does not know.

| Export               | Does                                                                                                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkName(fields)`  | Normalises types (`cn`, `commonName`, `E`, OIDs) and upper-cases C; throws for an unknown type, an empty value, a control character, RFC 5280 length limits (counted in characters), a country that is not two letters, a character PrintableString or IA5String cannot hold. |
| `buildName(fields)`  | `checkName`, then the pkijs `RelativeDistinguishedNames`, one field per RDN, in the given order. C, serialNumber, dnQualifier: PrintableString. emailAddress, DC: IA5String. Others: PrintableString when possible, else UTF8String.                                          |
| `readName(rdns)`     | The fields of a parsed name in stored order. Any directory string type comes back as text; a non-string value as `#` and its DER hex with `encoded: true`. A multi-valued RDN comes back as its fields, each after the first marked `sameRdn: true`.                          |
| `formatName(fields)` | RFC 4514 text: last RDN first, comma-joined (`+` inside a multi-valued RDN), `\` escapes (`CN=example.com,O=Example\, Inc.,C=US`). Types use the short names above, as OpenSSL prints them.                                                                                   |
| `nameTypeOid(type)`  | The OID for a short name, an alias or an OID; `null` if unknown.                                                                                                                                                                                                              |
| `MAX_NAME_FIELDS`    | 32.                                                                                                                                                                                                                                                                           |

## Subject alternative names

`SanEntry` is `{ kind, value, unicode? }`. Kinds a person can write: `dns`, `ip`, `email`, `uri`.
Kinds that are only read: `directory`, `registeredId`, `otherName`, `other`. `value` is what the
certificate holds (host names in `xn--` form); `unicode` is the decoded form when it differs.

| Export                       | Does                                                                                                                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `parseSan(text)`             | One name. A `DNS:`, `IP:`/`IP Address:`, `email:` or `URI:` prefix decides; otherwise an address is IP, `@` is e-mail, a scheme is URI, the rest is a host. Unicode hosts become `xn--` (NFC, lower case); `*.` only leftmost. |
| `parseSanList(text)`         | Names separated by lines, commas or spaces; duplicates dropped; at most `MAX_SANS` (100).                                                                                                                                      |
| `buildGeneralNames(entries)` | The pkijs `GeneralNames` for dns, ip, email and uri entries (tags 2, 7, 1, 6).                                                                                                                                                 |
| `readGeneralNames(names)`    | Entries of a parsed `GeneralNames`, in order, every kind.                                                                                                                                                                      |

## Shared pieces

| Export                                      | Does                                                                                                                                                                                          |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OID_NAMES`, `oidName`, `oidLabel`, `isOid` | Short names for name fields, extensions, key and signature algorithms, hashes, curves, key purposes. `oidName` is `null` when unknown, `oidLabel` falls back to the OID.                      |
| `fingerprints(der)`                         | `{ sha1, sha256 }` over the exact bytes, as colon hex.                                                                                                                                        |
| `colonHex(bytes)`                           | `AB:CD:EF`.                                                                                                                                                                                   |
| `serialNumberHex(bytes)`                    | A DER INTEGER's content bytes as upper-case hex, without the 00 sign byte; `negative` when the encoding is negative.                                                                          |
| `describePublicKey(spki)`                   | `{ kind, oid, bits?, curve? }`: RSA modulus size, EC curve and size, Ed25519/Ed448/X25519/X448, `other` with the OID.                                                                         |
| `signTbs(tbs, key)`                         | Signs DER with a Web Crypto key: RSA PKCS #1 v1.5 with the key's hash (SHA-256/384/512), ECDSA with the curve's hash (DER signature), Ed25519. Returns the AlgorithmIdentifier and signature. |
| `verifySignature(input)`                    | `'valid'`, `'invalid'`, or `'unchecked'` when Web Crypto lacks the algorithm or cannot read the key.                                                                                          |

Signing and verifying use only what Web Crypto has; a tool that offers Ed25519 detects it first.
Nothing here says whether a certificate is trusted: that needs root certificates the site does not
have.
