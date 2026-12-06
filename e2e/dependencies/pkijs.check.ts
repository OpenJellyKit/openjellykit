// X.509 with pkijs and asn1js on the platform's Web Crypto: make a self-signed
// ECDSA P-256 certificate, encode it as DER, parse it back and verify it.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  subject: 'Example Test',
  issuerMatches: true,
  serial: 4660,
  notAfter: '2027-01-01T00:00:00.000Z',
  // ecdsa-with-SHA256 (RFC 5758).
  signatureAlgorithm: '1.2.840.10045.4.3.2',
  verified: true,
  derStartsWithSequence: true,
  integer: [2, 2, 0x12, 0x34],
};

export default async function check() {
  const asn1js = await import('asn1js');
  const pkijs = await import('pkijs');
  const name = () =>
    new pkijs.AttributeTypeAndValue({
      type: '2.5.4.3', // commonName
      value: new asn1js.Utf8String({ value: 'Example Test' }),
    });
  const certificate = new pkijs.Certificate();
  certificate.version = 2;
  certificate.serialNumber = new asn1js.Integer({ value: 0x1234 });
  certificate.issuer.typesAndValues.push(name());
  certificate.subject.typesAndValues.push(name());
  certificate.notBefore.value = new Date(Date.UTC(2026, 0, 1));
  certificate.notAfter.value = new Date(Date.UTC(2027, 0, 1));
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  await certificate.subjectPublicKeyInfo.importKey(keys.publicKey);
  await certificate.sign(keys.privateKey, 'SHA-256');
  const der = certificate.toSchema(true).toBER();

  const parsed = pkijs.Certificate.fromBER(der);
  const subject = parsed.subject.typesAndValues[0]?.value.valueBlock.value;
  return {
    subject,
    issuerMatches: parsed.issuer.isEqual(parsed.subject),
    serial: parsed.serialNumber.valueBlock.valueDec,
    notAfter: parsed.notAfter.value.toISOString(),
    signatureAlgorithm: parsed.signatureAlgorithm.algorithmId,
    verified: await parsed.verify(),
    derStartsWithSequence: new Uint8Array(der)[0] === 0x30,
    integer: [...new Uint8Array(new asn1js.Integer({ value: 0x1234 }).toBER())],
  };
}
