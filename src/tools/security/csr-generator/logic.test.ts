import { createPrivateKey, createPublicKey, verify as nodeVerify } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { loadPki, readGeneralNames, readName, readPem } from '@/engines/x509-fields';
import {
  KEY_TYPE_NAMES,
  fileBase,
  generateRequestKey,
  requestContent,
  requestReadout,
  signRequest,
  subjectFields,
  type KeyType,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);
const options = (patch: Partial<Options>): Options => ({ ...base, ...patch });

async function rejects(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected a rejection');
}

/** Parses a produced request with pkijs, independently of the code that wrote it. */
async function parseRequest(pem: string) {
  const { pkijs } = await loadPki();
  const blocks = readPem(pem);
  expect(blocks).toHaveLength(1);
  expect(blocks[0]?.label).toBe('CERTIFICATE REQUEST');
  const der = blocks[0]?.der ?? new Uint8Array();
  const csr = pkijs.CertificationRequest.fromBER(der);
  const extensionRequest = csr.attributes?.find(
    (attribute) => attribute.type === '1.2.840.113549.1.9.14',
  );
  const extensions = extensionRequest
    ? pkijs.Extensions.fromBER(extensionRequest.values[0]?.toBER() ?? new ArrayBuffer(0))
    : null;
  const san = extensions?.extensions.find((extension) => extension.extnID === '2.5.29.17');
  const sans = san
    ? await readGeneralNames(
        pkijs.GeneralNames.fromBER(Uint8Array.from(san.extnValue.valueBlock.valueHexView)).names,
      )
    : [];
  const spki = new Uint8Array(csr.subjectPublicKeyInfo.toSchema().toBER());
  const signature = new Uint8Array(csr.signatureValue.valueBlock.valueHexView);
  return { csr, der, sans, san, spki, signature, tbs: new Uint8Array(csr.tbsView) };
}

const SUBJECT = {
  commonName: 'www.example.com',
  organization: 'Zoë & Co, Ltd',
  organizationalUnit: 'Web',
  locality: 'Wellington',
  state: 'Wellington',
  country: 'nz',
  email: 'admin@example.com',
  sans: 'example.com\n192.0.2.10\n2001:db8::1\nbücher.example',
};

describe('subjectFields', () => {
  it('orders the subject as OpenSSL does, trims values and leaves out empty fields', () => {
    expect(subjectFields(options({ ...SUBJECT, organization: '  Example  ', state: ' ' }))).toEqual(
      [
        { type: 'C', value: 'nz' },
        { type: 'L', value: 'Wellington' },
        { type: 'O', value: 'Example' },
        { type: 'OU', value: 'Web' },
        { type: 'CN', value: 'www.example.com' },
        { type: 'emailAddress', value: 'admin@example.com' },
      ],
    );
    expect(subjectFields(base)).toEqual([]);
  });
});

describe('requestContent', () => {
  it('puts a host name common name first among the alternative names', async () => {
    const content = await requestContent(options(SUBJECT));
    expect(content.subject.at(0)).toEqual({ type: 'C', value: 'NZ' });
    expect(content.sans.map((san) => san.value)).toEqual([
      'www.example.com',
      'example.com',
      '192.0.2.10',
      '2001:db8::1',
      'xn--bcher-kva.example',
    ]);
  });

  it('does not repeat a name already listed, and adds nothing when asked not to', async () => {
    const listed = await requestContent(
      options({ commonName: 'example.com', sans: 'www.example.com\nEXAMPLE.com' }),
    );
    expect(listed.sans.map((san) => san.value)).toEqual(['www.example.com', 'example.com']);
    const off = await requestContent(
      options({ commonName: 'example.com', sans: '', cnInSans: false }),
    );
    expect(off.sans).toEqual([]);
  });

  it('writes an internationalised host name common name in xn-- form', async () => {
    const content = await requestContent(options({ commonName: 'Bücher.example' }));
    expect(content.subject).toEqual([{ type: 'CN', value: 'xn--bcher-kva.example' }]);
    expect(content.sans).toEqual([
      { kind: 'dns', value: 'xn--bcher-kva.example', unicode: 'bücher.example' },
    ]);
  });

  it('keeps a common name that is not a host name as typed, out of the list', async () => {
    for (const commonName of ['Jane Doe', 'Server', 'Ünïcode Root CA 😀']) {
      const content = await requestContent(options({ commonName }));
      expect(content.subject).toEqual([{ type: 'CN', value: commonName }]);
      expect(content.sans).toEqual([]);
    }
    const address = await requestContent(options({ commonName: '10.0.0.1' }));
    expect(address.sans).toEqual([{ kind: 'ip', value: '10.0.0.1' }]);
  });

  it('needs a name, and passes on what is wrong with a field', async () => {
    expect(await rejects(requestContent(base))).toBe(s.needName);
    expect(await rejects(requestContent(options({ commonName: '   ' })))).toBe(s.needName);
    expect(await requestContent(options({ sans: 'example.org' }))).toEqual({
      subject: [],
      sans: [{ kind: 'dns', value: 'example.org' }],
    });
    expect(await rejects(requestContent(options({ commonName: 'a.example', country: 'N' })))).toBe(
      'The country (C) must be a two-letter code such as US, DE or JP.',
    );
    expect(await rejects(requestContent(options({ commonName: 'x'.repeat(65) })))).toMatch(
      /at most 64 characters/,
    );
    expect(await rejects(requestContent(options({ sans: 'exa_mple.com' })))).toMatch(
      /not a valid host name/,
    );
  });
});

describe('fileBase', () => {
  it('makes a file name from the common name', () => {
    expect(fileBase('www.example.com')).toBe('www.example.com');
    expect(fileBase('*.Example.com')).toBe('wildcard.example.com');
    expect(fileBase('Jane Doe / Ops')).toBe('jane-doe-ops');
    expect(fileBase('😀')).toBe('request');
    expect(fileBase('')).toBe('request');
    expect(fileBase('a'.repeat(200))).toHaveLength(64);
  });
});

describe('generateRequestKey', () => {
  it('asks Web Crypto for the chosen key', async () => {
    const calls: unknown[] = [];
    const fake = {
      generateKey: (params: unknown) => {
        calls.push(params);
        return Promise.resolve({} as CryptoKeyPair);
      },
    } as unknown as SubtleCrypto;
    for (const type of Object.keys(KEY_TYPE_NAMES) as KeyType[]) {
      await generateRequestKey(type, fake);
    }
    expect(calls).toEqual([
      expect.objectContaining({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, hash: 'SHA-256' }),
      expect.objectContaining({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 3072 }),
      expect.objectContaining({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 4096 }),
      { name: 'ECDSA', namedCurve: 'P-256' },
      { name: 'ECDSA', namedCurve: 'P-384' },
      { name: 'Ed25519' },
    ]);
  });

  it('says so in words when the browser has no Ed25519', async () => {
    const fake = {
      generateKey: () => Promise.reject(new DOMException('Unrecognized name', 'NotSupportedError')),
    } as unknown as SubtleCrypto;
    expect(await rejects(generateRequestKey('ed25519', fake))).toBe(s.noEd25519);
    expect(await rejects(generateRequestKey('ecdsa-p256', fake))).toBe('Unrecognized name');
  });

  describe('without Web Crypto', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('says the page needs it', async () => {
      vi.stubGlobal('crypto', undefined);
      expect(await rejects(generateRequestKey('rsa-2048'))).toBe(s.noSubtle);
    });
  });
});

describe('signRequest', () => {
  const cases: [KeyType, string, string | null][] = [
    ['rsa-2048', '1.2.840.113549.1.1.11', 'sha256'],
    ['ecdsa-p256', '1.2.840.10045.4.3.2', 'sha256'],
    ['ecdsa-p384', '1.2.840.10045.4.3.3', 'sha384'],
    ['ed25519', '1.3.101.112', null],
  ];

  for (const [type, signatureOid, hash] of cases) {
    it(`writes a request that verifies, for ${type}`, async () => {
      const key = await generateRequestKey(type);
      const content = await requestContent(options({ ...SUBJECT, keyType: type }));
      const signed = await signRequest(key, content);
      const parsed = await parseRequest(signed.csrPem);

      // Version 1 (0), subject in order and types, SANs as entered.
      expect(parsed.csr.version).toBe(0);
      expect(readName(parsed.csr.subject)).toEqual([
        { type: 'C', value: 'NZ' },
        { type: 'ST', value: 'Wellington' },
        { type: 'L', value: 'Wellington' },
        { type: 'O', value: 'Zoë & Co, Ltd' },
        { type: 'OU', value: 'Web' },
        { type: 'CN', value: 'www.example.com' },
        { type: 'emailAddress', value: 'admin@example.com' },
      ]);
      expect(parsed.sans).toEqual([
        { kind: 'dns', value: 'www.example.com' },
        { kind: 'dns', value: 'example.com' },
        { kind: 'ip', value: '192.0.2.10' },
        { kind: 'ip', value: '2001:db8::1' },
        { kind: 'dns', value: 'xn--bcher-kva.example', unicode: 'bücher.example' },
      ]);
      expect(parsed.san?.critical).toBe(false);

      // The signature algorithm for the key type, verified by node:crypto against the embedded key.
      expect(parsed.csr.signatureAlgorithm.algorithmId).toBe(signatureOid);
      const publicKey = createPublicKey({
        key: Buffer.from(parsed.spki),
        format: 'der',
        type: 'spki',
      });
      expect(
        nodeVerify(hash, parsed.tbs, { key: publicKey, dsaEncoding: 'der' }, parsed.signature),
      ).toBe(true);
      if (type !== 'ed25519') expect(await parsed.csr.verify()).toBe(true);

      // The private key is PKCS #8 and belongs to the public key in the request.
      expect(signed.keyPem.startsWith('-----BEGIN PRIVATE KEY-----\n')).toBe(true);
      const privateKey = createPrivateKey({ key: signed.keyPem, format: 'pem' });
      expect(
        createPublicKey(privateKey)
          .export({ format: 'der', type: 'spki' })
          .equals(Buffer.from(parsed.spki)),
      ).toBe(true);

      expect(signed.csrFilename).toBe('www.example.com.csr');
      expect(signed.keyFilename).toBe('www.example.com.key');
      expect(signed.subject).toBe(
        'emailAddress=admin@example.com,CN=www.example.com,OU=Web,O=Zoë & Co\\, Ltd,L=Wellington,ST=Wellington,C=NZ',
      );
      expect(signed.checkCommand).toBe('openssl req -in www.example.com.csr -noout -text -verify');
    });
  }

  it('encodes the subject string types and an empty attributes field exactly', async () => {
    const key = await generateRequestKey('ecdsa-p256');
    const signed = await signRequest(
      key,
      await requestContent(options({ commonName: 'Zoë', country: 'de', cnInSans: false })),
    );
    const parsed = await parseRequest(signed.csrPem);
    const tags = parsed.csr.subject.typesAndValues.map(
      (field) => (field.value as unknown as { idBlock: { tagNumber: number } }).idBlock.tagNumber,
    );
    expect(tags).toEqual([19, 12]);
    expect(parsed.csr.attributes ?? []).toEqual([]);
    // [0] with nothing in it ends the request info.
    expect(Buffer.from(parsed.tbs.slice(-2)).toString('hex')).toBe('a000');
    expect(signed.signatureAlgorithm).toBe('ecdsa-with-SHA256');
  });

  it('marks the alternative names critical when the subject is empty', async () => {
    const key = await generateRequestKey('ecdsa-p256');
    const signed = await signRequest(key, await requestContent(options({ sans: 'example.org' })));
    const parsed = await parseRequest(signed.csrPem);
    expect(parsed.csr.subject.typesAndValues).toEqual([]);
    expect(parsed.san?.critical).toBe(true);
    expect(signed.csrFilename).toBe('example.org.csr');
  });

  it('wraps the PEM at 64 columns', async () => {
    const key = await generateRequestKey('rsa-2048');
    const signed = await signRequest(key, await requestContent(options(SUBJECT)));
    const lines = signed.csrPem.trimEnd().split('\n').slice(1, -1);
    expect(lines.slice(0, -1).every((line) => line.length === 64)).toBe(true);
    expect(signed.keyPem.trimEnd().endsWith('-----END PRIVATE KEY-----')).toBe(true);
  });
});

describe('requestReadout', () => {
  it('lists the subject, the names with their Unicode form, the key and the check command', async () => {
    const key = await generateRequestKey('ecdsa-p256');
    const signed = await signRequest(key, await requestContent(options(SUBJECT)));
    const readout = requestReadout(signed, 'ecdsa-p256');
    const [details, names, check] = readout.sections;
    expect(details).toMatchObject({
      kind: 'rows',
      rows: [
        { label: s.subject, value: signed.subject, copy: true },
        { label: s.key, value: 'ECDSA P-256' },
        { label: s.signatureAlgorithm, value: 'ecdsa-with-SHA256' },
      ],
    });
    expect(names).toMatchObject({
      kind: 'rows',
      rows: [
        { label: 'DNS', value: 'www.example.com' },
        { label: 'DNS', value: 'example.com' },
        { label: 'IP', value: '192.0.2.10' },
        { label: 'IP', value: '2001:db8::1' },
        { label: 'DNS', value: 'xn--bcher-kva.example', hint: 'bücher.example' },
      ],
    });
    expect(check).toEqual({ kind: 'code', title: s.check, text: signed.checkCommand });
  });

  it('says when the subject is empty and when there are no names', () => {
    const readout = requestReadout(
      {
        csrPem: '',
        keyPem: '',
        csrFilename: 'request.csr',
        keyFilename: 'request.key',
        subject: '',
        sans: [],
        signatureAlgorithm: 'Ed25519',
        checkCommand: '',
      },
      'ed25519',
    );
    expect(readout.sections[0]).toMatchObject({ rows: [{ value: s.emptySubject }, {}, {}] });
    expect(readout.sections[1]).toMatchObject({ rows: [{ value: s.none }] });
  });
});
