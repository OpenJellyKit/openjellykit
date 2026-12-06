import { code } from '@/lib/strings';

/**
 * Names for the object identifiers certificates and requests use: name
 * fields, extensions, key and signature algorithms, curves and key purposes.
 * The names are the short ones people meet in OpenSSL output and the RFCs;
 * they are identifiers, not prose, so they are not in the strings table.
 */
// One OID and its name a line; lines starting with # group them.
const TABLE = code`
# Name attributes (RFC 5280, RFC 4519, CA/Browser Forum EV)
2.5.4.3 CN
2.5.4.4 SN
2.5.4.5 serialNumber
2.5.4.6 C
2.5.4.7 L
2.5.4.8 ST
2.5.4.9 STREET
2.5.4.10 O
2.5.4.11 OU
2.5.4.12 title
2.5.4.15 businessCategory
2.5.4.17 postalCode
2.5.4.41 name
2.5.4.42 GN
2.5.4.43 initials
2.5.4.44 generationQualifier
2.5.4.46 dnQualifier
2.5.4.65 pseudonym
2.5.4.97 organizationIdentifier
0.9.2342.19200300.100.1.1 UID
0.9.2342.19200300.100.1.25 DC
1.2.840.113549.1.9.1 emailAddress
1.3.6.1.4.1.311.60.2.1.1 jurisdictionL
1.3.6.1.4.1.311.60.2.1.2 jurisdictionST
1.3.6.1.4.1.311.60.2.1.3 jurisdictionC

# Certificate extensions (RFC 5280 and common private ones)
2.5.29.14 subjectKeyIdentifier
2.5.29.15 keyUsage
2.5.29.16 privateKeyUsagePeriod
2.5.29.17 subjectAltName
2.5.29.18 issuerAltName
2.5.29.19 basicConstraints
2.5.29.30 nameConstraints
2.5.29.31 cRLDistributionPoints
2.5.29.32 certificatePolicies
2.5.29.33 policyMappings
2.5.29.35 authorityKeyIdentifier
2.5.29.36 policyConstraints
2.5.29.37 extKeyUsage
2.5.29.46 freshestCRL
2.5.29.54 inhibitAnyPolicy
1.3.6.1.5.5.7.1.1 authorityInfoAccess
1.3.6.1.5.5.7.1.11 subjectInfoAccess
1.3.6.1.5.5.7.1.24 tlsFeature
1.3.6.1.4.1.11129.2.4.2 signedCertificateTimestampList
1.3.6.1.4.1.11129.2.4.3 precertificatePoison
2.16.840.1.113730.1.1 nsCertType
2.16.840.1.113730.1.13 nsComment
1.3.6.1.4.1.311.20.2 msCertificateTemplateName
1.3.6.1.4.1.311.21.7 msCertificateTemplate
1.3.6.1.4.1.311.21.10 msApplicationPolicies

# Request attributes (PKCS #9)
1.2.840.113549.1.9.7 challengePassword
1.2.840.113549.1.9.14 extensionRequest

# Public key algorithms
1.2.840.113549.1.1.1 rsaEncryption
1.2.840.113549.1.1.10 RSASSA-PSS
1.2.840.10045.2.1 id-ecPublicKey
1.2.840.10040.4.1 DSA
1.3.101.110 X25519
1.3.101.111 X448
1.3.101.112 Ed25519
1.3.101.113 Ed448

# Signature algorithms
1.2.840.113549.1.1.4 md5WithRSAEncryption
1.2.840.113549.1.1.5 sha1WithRSAEncryption
1.2.840.113549.1.1.11 sha256WithRSAEncryption
1.2.840.113549.1.1.12 sha384WithRSAEncryption
1.2.840.113549.1.1.13 sha512WithRSAEncryption
1.2.840.113549.1.1.14 sha224WithRSAEncryption
1.2.840.10045.4.1 ecdsa-with-SHA1
1.2.840.10045.4.3.1 ecdsa-with-SHA224
1.2.840.10045.4.3.2 ecdsa-with-SHA256
1.2.840.10045.4.3.3 ecdsa-with-SHA384
1.2.840.10045.4.3.4 ecdsa-with-SHA512
1.2.840.10040.4.3 dsa-with-SHA1
2.16.840.1.101.3.4.3.2 dsa-with-SHA256

# Hash algorithms
1.3.14.3.2.26 SHA-1
2.16.840.1.101.3.4.2.1 SHA-256
2.16.840.1.101.3.4.2.2 SHA-384
2.16.840.1.101.3.4.2.3 SHA-512

# Named curves
1.2.840.10045.3.1.7 P-256
1.3.132.0.34 P-384
1.3.132.0.35 P-521
1.3.132.0.10 secp256k1
1.3.36.3.3.2.8.1.1.7 brainpoolP256r1
1.3.36.3.3.2.8.1.1.11 brainpoolP384r1
1.3.36.3.3.2.8.1.1.13 brainpoolP512r1

# Extended key usage purposes (RFC 5280 and common private ones)
2.5.29.37.0 anyExtendedKeyUsage
1.3.6.1.5.5.7.3.1 serverAuth
1.3.6.1.5.5.7.3.2 clientAuth
1.3.6.1.5.5.7.3.3 codeSigning
1.3.6.1.5.5.7.3.4 emailProtection
1.3.6.1.5.5.7.3.8 timeStamping
1.3.6.1.5.5.7.3.9 OCSPSigning
1.3.6.1.4.1.311.10.3.3 msSGC
1.3.6.1.4.1.311.10.3.4 msEFS
1.3.6.1.4.1.311.20.2.2 msSmartcardLogin
2.16.840.1.113730.4.1 nsSGC

# Access methods and other names
1.3.6.1.5.5.7.48.1 OCSP
1.3.6.1.5.5.7.48.2 caIssuers
1.3.6.1.4.1.311.20.2.3 UPN
`;

export const OID_NAMES: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    TABLE.split('\n')
      .map((line) => line.trim().split(' '))
      .filter(
        (parts): parts is [string, string] => parts.length === 2 && !parts[0]?.startsWith('#'),
      ),
  ),
);

/** The short name of an OID, or null when the table does not have it. */
export function oidName(oid: string): string | null {
  return Object.hasOwn(OID_NAMES, oid) ? (OID_NAMES[oid] ?? null) : null;
}

/** The short name of an OID, or the dotted OID itself. */
export function oidLabel(oid: string): string {
  return oidName(oid) ?? oid;
}

/** True for a dotted object identifier such as 1.2.840.113549. */
export function isOid(text: string): boolean {
  return /^[0-2](\.(0|[1-9][0-9]*))+$/.test(text);
}
