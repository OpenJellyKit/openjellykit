import { generateKeyPairSync, X509Certificate } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '@/engines/base64';
import { MAX_DEPTH, readDer } from './asn1';
import {
  convert,
  downloadName,
  identify,
  inputFromBytes,
  MAX_BLOCKS,
  readInput,
  toPem,
  type Identity,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const AUTO: Options = { label: 'auto' };

// Keys come from Node's own crypto (OpenSSL), an independent encoder, so no private
// key is stored in the repository.
const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 });
const ec = generateKeyPairSync('ec', { namedCurve: 'P-384' });
const ed = generateKeyPairSync('ed25519');
const dsa = generateKeyPairSync('dsa', { modulusLength: 2048, divisorLength: 256 });

const pem = (key: { export(options: object): string | Buffer }, options: object) =>
  String(key.export({ format: 'pem', ...options }));
const der = (key: { export(options: object): string | Buffer }, options: object) =>
  new Uint8Array(key.export({ format: 'der', ...options }) as Buffer);

function identityOf(bytes: Uint8Array, hint: string | null = null): Identity {
  return identify(bytes, readDer(bytes), hint);
}

// Made with `openssl req -new` for a P-384 key and the subject CN=csr.test.
const CSR = `-----BEGIN CERTIFICATE REQUEST-----
MIIBCzCBkgIBADATMREwDwYDVQQDDAhjc3IudGVzdDB2MBAGByqGSM49AgEGBSuB
BAAiA2IABL6yYBO0UNLRPkkExznqFH5oIF4V7jP+flsx9PXUlexA//4RyurIFN8S
WQQIAAV3SefTEQQ5+4c6WWZFc+ssPpkhFiJJ4EXHOaNe4usrTLMkx4+gRFG1JXAL
RGxAGHK2qKAAMAoGCCqGSM49BAMCA2gAMGUCMA7EPFND2bZQD4XuKjEw/aidTnLU
DAtoxvTCnMsKQu6yAtngKY3pI/Dpb+c4XYU3fQIxALv9BZs328PMa5KSoanw7HCH
tobIUFExOxndfALRv4NR5LRceAdP1URfczwU9dZxgQ==
-----END CERTIFICATE REQUEST-----`;

describe('identify', () => {
  it('recognises the sample certificate, as Node reads it', () => {
    const [block] = readInput(s.sample);
    const certificate = new X509Certificate(Buffer.from(block!.der));
    expect(certificate.subject).toBe('CN=example.test');
    expect(identityOf(block!.der)).toEqual({
      kind: 'certificate',
      keyAlgorithm: 'Ed25519',
      signatureAlgorithm: 'Ed25519',
    });
  });

  it('recognises every form of RSA key, with its size', () => {
    expect(identityOf(der(rsa.publicKey, { type: 'spki' }))).toEqual({
      kind: 'public-key',
      keyAlgorithm: 'RSA',
      bits: 1024,
    });
    expect(identityOf(der(rsa.publicKey, { type: 'pkcs1' }))).toEqual({
      kind: 'rsa-public-key',
      keyAlgorithm: 'RSA',
      bits: 1024,
    });
    expect(identityOf(der(rsa.privateKey, { type: 'pkcs1' }))).toEqual({
      kind: 'rsa-private-key',
      keyAlgorithm: 'RSA',
      bits: 1024,
    });
    expect(identityOf(der(rsa.privateKey, { type: 'pkcs8' }))).toEqual({
      kind: 'private-key',
      keyAlgorithm: 'RSA',
      bits: 1024,
    });
  });

  it('recognises EC, Ed25519 and DSA keys', () => {
    const p384 = { keyAlgorithm: 'EC', curve: 'P-384', bits: 384 };
    expect(identityOf(der(ec.publicKey, { type: 'spki' }))).toEqual({
      kind: 'public-key',
      ...p384,
    });
    expect(identityOf(der(ec.privateKey, { type: 'sec1' }))).toEqual({
      kind: 'ec-private-key',
      ...p384,
    });
    expect(identityOf(der(ec.privateKey, { type: 'pkcs8' }))).toEqual({
      kind: 'private-key',
      ...p384,
    });
    expect(identityOf(der(ed.publicKey, { type: 'spki' }))).toEqual({
      kind: 'public-key',
      keyAlgorithm: 'Ed25519',
    });
    expect(identityOf(der(dsa.publicKey, { type: 'spki' }))).toEqual({
      kind: 'public-key',
      keyAlgorithm: 'DSA',
      bits: 2048,
    });
  });

  it('recognises an encrypted private key and its scheme', () => {
    const encrypted = der(ed.privateKey, {
      type: 'pkcs8',
      cipher: 'aes-256-cbc',
      passphrase: 'secret',
    });
    expect(identityOf(encrypted)).toEqual({ kind: 'encrypted-private-key', encryption: 'PBES2' });
  });

  it('recognises a signing request, EC parameters and DH parameters', () => {
    expect(identityOf(readInput(CSR)[0]!.der)).toEqual({
      kind: 'csr',
      keyAlgorithm: 'EC',
      curve: 'P-384',
      bits: 384,
      signatureAlgorithm: 'ecdsa-with-SHA256',
    });
    const parameters = readInput(
      '-----BEGIN EC PARAMETERS-----\nBggqhkjOPQMBBw==\n-----END EC PARAMETERS-----',
    );
    expect(identityOf(parameters[0]!.der)).toEqual({
      kind: 'ec-parameters',
      curve: 'P-256',
      bits: 256,
    });
    // SEQUENCE { INTEGER 0x00ff…(9 bytes), INTEGER 2 }
    const dh = new Uint8Array([
      0x30,
      0x0e,
      0x02,
      0x09,
      0x00,
      ...new Array(8).fill(0xff),
      0x02,
      0x01,
      0x02,
    ]);
    expect(identityOf(dh).kind).toBe('dh-parameters');
    expect(identityOf(dh, 'RSA PUBLIC KEY').kind).toBe('rsa-public-key');
  });

  it('recognises a CRL by the time directly inside its signed part', () => {
    // SEQUENCE { SEQUENCE { SEQUENCE{OID}, SEQUENCE{}, UTCTime }, SEQUENCE{OID}, BIT STRING }
    const oid = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b];
    const time = [0x17, 0x0d, ...new TextEncoder().encode('260101000000Z')];
    const algorithm = [0x30, oid.length, ...oid];
    const tbsBody = [...algorithm, 0x30, 0x00, ...time];
    const all = [0x30, tbsBody.length, ...tbsBody, ...algorithm, 0x03, 0x02, 0x00, 0x00];
    const crl = new Uint8Array([0x30, all.length, ...all]);
    expect(identityOf(crl)).toEqual({ kind: 'crl', signatureAlgorithm: 'sha256WithRSAEncryption' });
  });

  it('calls anything else unrecognised', () => {
    expect(identityOf(new Uint8Array([0x04, 0x02, 0x01, 0x02])).kind).toBe('unknown');
    expect(identityOf(new Uint8Array([0x30, 0x03, 0x01, 0x01, 0xff])).kind).toBe('unknown');
  });
});

describe('readInput', () => {
  it('reads PEM, Base64 and hexadecimal to the same bytes', () => {
    const bytes = der(rsa.publicKey, { type: 'spki' });
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    for (const text of [
      pem(rsa.publicKey, { type: 'spki' }),
      bytesToBase64(bytes),
      bytesToBase64(bytes).replace(/(.{60})/g, '$1\n'),
      hex,
      hex.toUpperCase().replace(/(..)/g, '$1:'),
    ]) {
      expect(readInput(text)[0]?.der).toEqual(bytes);
    }
  });

  it('reads every block of a chain, ignoring text around and between them', () => {
    const chain = `subject=CN=a\n${s.sample}\nissuer=CN=b\r\n${pem(ec.publicKey, { type: 'spki' })}`;
    const blocks = readInput(chain);
    expect(blocks.map((block) => block.label)).toEqual(['CERTIFICATE', 'PUBLIC KEY']);
  });

  it('skips RFC 1421 headers but refuses an old-style encrypted key', () => {
    const withHeader = s.sample.replace('-----\nMIIB', '-----\nComment: test\nMIIB');
    expect(readInput(withHeader)[0]?.der).toEqual(readInput(s.sample)[0]?.der);
    const legacy =
      '-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,00\n\nAAAA\n-----END RSA PRIVATE KEY-----';
    expect(() => readInput(legacy)).toThrow(s.legacyEncrypted);
  });

  it('explains what it cannot read', () => {
    expect(readInput('  ')).toEqual([]);
    expect(() => readInput('-----BEGIN CERTIFICATE-----\nMIIB')).toThrow(s.unclosed('CERTIFICATE'));
    expect(() => readInput('-----BEGIN CERTIFICATE-----\nAAAA\n-----END PUBLIC KEY-----')).toThrow(
      s.unclosed('CERTIFICATE'),
    );
    expect(() => readInput('-----BEGIN CERTIFICATE-----\n!!!!\n-----END CERTIFICATE-----')).toThrow(
      s.badBase64(1),
    );
    expect(() => readInput('héllo wörld')).toThrow(s.notPem);
  });

  it('stays quick on a megabyte of BEGIN lines that never end', () => {
    const unended = '-----BEGIN CERTIFICATE-----\nAAAA\n'.repeat(30_000);
    const started = performance.now();
    expect(() => readInput(unended)).toThrow(s.unclosed('CERTIFICATE'));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('convert', () => {
  it('round-trips: PEM to DER and back gives the same PEM', () => {
    const original = pem(ec.publicKey, { type: 'spki' });
    const [block] = convert(original, AUTO).blocks;
    expect(block?.pem).toBe(original);
    const [again] = convert(bytesToBase64(block!.der), AUTO).blocks;
    expect(again?.pem).toBe(original);
    expect(again?.base64).toBe(bytesToBase64(block!.der));
  });

  it('labels DER by what it is, and lets the person override the label', () => {
    const bytes = der(rsa.privateKey, { type: 'pkcs1' });
    expect(convert(bytesToBase64(bytes), AUTO).blocks[0]?.pemLabel).toBe('RSA PRIVATE KEY');
    expect(convert(bytesToBase64(bytes), { label: 'private-key' }).blocks[0]?.pem).toMatch(
      /^-----BEGIN PRIVATE KEY-----\n/,
    );
  });

  it('warns about private keys and about a label that does not match the data', () => {
    const key = convert(pem(ed.privateKey, { type: 'pkcs8' }), AUTO).blocks[0]!;
    expect(JSON.stringify(key.readout)).toContain(s.privateWarning);
    const mislabelled = pem(ed.publicKey, { type: 'spki' }).replace(/PUBLIC KEY/g, 'CERTIFICATE');
    const block = convert(mislabelled, AUTO).blocks[0]!;
    expect(block.pemLabel).toBe('PUBLIC KEY');
    expect(JSON.stringify(block.readout)).toContain(s.labelMismatch('CERTIFICATE', 'PUBLIC KEY'));
  });

  it('keeps unknown data convertible, asking for a label only when it has none', () => {
    const unknown = bytesToBase64(new Uint8Array([0x04, 0x03, 0x01, 0x02, 0x03]));
    const block = convert(unknown, AUTO).blocks[0]!;
    expect(block.pem).toBeNull();
    expect(JSON.stringify(block.readout)).toContain(s.needLabel);
    expect(convert(unknown, { label: 'pkcs7' }).blocks[0]?.pem).toContain('BEGIN PKCS7');
    expect(
      convert(toPem(new Uint8Array([0x04, 0x01, 0x00]), 'MY DATA'), AUTO).blocks[0]?.pemLabel,
    ).toBe('MY DATA');
  });

  it('refuses data that is not DER, or has bytes after it', () => {
    expect(() => convert('MAUB', AUTO)).toThrow(s.notDer(1));
    const bytes = der(ed.publicKey, { type: 'spki' });
    expect(() => convert(bytesToBase64(new Uint8Array([...bytes, 0, 0])), AUTO)).toThrow(
      s.trailing(1, 2),
    );
    // A length that claims more than there is.
    expect(() =>
      convert(bytesToBase64(new Uint8Array([0x30, 0x84, 0x7f, 0xff, 0xff, 0xff, 0x00])), AUTO),
    ).toThrow(s.notDer(1));
    // Indefinite length is BER, not DER.
    expect(() => convert(bytesToBase64(new Uint8Array([0x30, 0x80, 0x00, 0x00])), AUTO)).toThrow(
      s.notDer(1),
    );
  });

  it('refuses nesting deep enough to threaten the stack', () => {
    const depth = MAX_DEPTH + 5;
    const bytes = new Uint8Array(depth * 2);
    for (let level = 0; level < depth; level += 1) {
      bytes[level * 2] = 0x30;
      bytes[level * 2 + 1] = Math.min(127, (depth - level - 1) * 2);
    }
    // Lengths above 127 need the long form; keep this deep but short.
    expect(depth * 2).toBeLessThan(128);
    expect(() => convert(bytesToBase64(bytes), AUTO)).toThrow(s.tooDeep);
  });

  it('caps the number of blocks shown', () => {
    const many = Array.from({ length: MAX_BLOCKS + 3 }, () => s.sample).join('\n');
    const result = convert(many, AUTO);
    expect(result.blocks).toHaveLength(MAX_BLOCKS);
    expect(result.total).toBe(MAX_BLOCKS + 3);
  });
});

describe('inputFromBytes', () => {
  it('turns DER into Base64 and keeps PEM text', () => {
    const bytes = der(rsa.publicKey, { type: 'spki' });
    expect(inputFromBytes(bytes)).toBe(bytesToBase64(bytes));
    const text = pem(rsa.publicKey, { type: 'spki' });
    expect(inputFromBytes(new TextEncoder().encode(text))).toBe(text);
    expect(inputFromBytes(new TextEncoder().encode(` ${bytesToBase64(bytes)}\n`))).toBe(
      bytesToBase64(bytes),
    );
  });

  it('refuses a file that is neither', () => {
    expect(() => inputFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]))).toThrow(
      s.unreadableFile,
    );
  });
});

describe('downloadName', () => {
  it('uses the opened file’s name, or the kind, and numbers several blocks', () => {
    const [block] = convert(s.sample, AUTO).blocks;
    expect(downloadName('server', block!, 1, 'der')).toBe('server.der');
    expect(downloadName(null, block!, 1, 'pem')).toBe('certificate.pem');
    expect(downloadName(null, block!, 2, 'pem')).toBe('certificate-1.pem');
  });
});
