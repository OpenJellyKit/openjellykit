import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '@/engines/base64';
import { certificateTime, fingerprintReadout, MAX_KEYS, parseKeys, readKeyBlob } from './logic';
import { s } from './strings';

// Keys made with OpenSSH's ssh-keygen; the expected values are what `ssh-keygen -l`,
// `ssh-keygen -l -E md5` and `ssh-keygen -lv` printed for them.
const ED25519 =
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHEfYPPomp9rESK/4pYY/O7FFMESYWlGayF+AUuBOdeG ada@example.com';
const RSA =
  'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQCuUEPvWpiuWGoHk8Dxk/fvm7oI2SZ60J1wlxfG5DZOu4QjauabTDakE8s6aZ5jc+lqj3TNEdrsh2jUpWHswzAlSkc21MfqwJUp19D+5aDlSWUgHrdFkqcXQavKYxetZzfhWRj12nRTUWjOH4bGXciuhrHKJuWj20DWlOrskmyV/k7zUWOnAzh5SPSWJpxEJcsLglHLpQKwV+J1xyl0WLC/MdAVmacYcJ9QXzyKbxFMDy45qtJiUpS81PUd6uO5KRDylToraYJtpv8i9IdvFEjua1quNBoPko3JXQ0ZDZ863TzZ7lyqaSa5DDY5DP/i211OG0iSZxkqViO6Mly0YXpd rsa test';
const ECDSA =
  'ecdsa-sha2-nistp384 AAAAE2VjZHNhLXNoYTItbmlzdHAzODQAAAAIbmlzdHAzODQAAABhBKbWtfWvqE70gHOSzzhVQOvMQFdLRE3gTYIbPaPLPtz2qF5isbPqW6CbBqK/kIsRxKl9k0AWOrIa8orVDwRVUb7Lyko61Y4jzcwJEt0uQr9dnQ3pP6sWV8kKi44+aOdoUQ==';
const CERT =
  'ssh-ed25519-cert-v01@openssh.com AAAAIHNzaC1lZDI1NTE5LWNlcnQtdjAxQG9wZW5zc2guY29tAAAAIHeiX3ZEAxrW4m2cpqaKBu8Ys9R4JyPpacxI+qjyeacQAAAAIHEfYPPomp9rESK/4pYY/O7FFMESYWlGayF+AUuBOdeGAAAAAAAAAAAAAAABAAAACHRlc3RjZXJ0AAAACQAAAAVhbGljZQAAAABrFCugAAAAAGz0Df8AAAAAAAAAggAAABVwZXJtaXQtWDExLWZvcndhcmRpbmcAAAAAAAAAF3Blcm1pdC1hZ2VudC1mb3J3YXJkaW5nAAAAAAAAABZwZXJtaXQtcG9ydC1mb3J3YXJkaW5nAAAAAAAAAApwZXJtaXQtcHR5AAAAAAAAAA5wZXJtaXQtdXNlci1yYwAAAAAAAAAAAAAAMwAAAAtzc2gtZWQyNTUxOQAAACDKnw7mo5leX9WH2S4faORo3m+vgvBZh5mE27NGH8TegwAAAFMAAAALc3NoLWVkMjU1MTkAAABAGbCfzKtZMm8SmdSPbmZ086ITb9UWpN502PTFfhE3KxhxbZOPJVD6B3cp4jUUw6fcKrchCj4apfFrMgmdRGtrDw== ada@example.com';

const ED25519_ART = [
  '+--[ED25519 256]--+',
  '|    .+E+*++.     |',
  '|    oo.BoBo..    |',
  '|     oo+B...     |',
  '|     .+o.+ o     |',
  '|   +oo+.S =      |',
  '|  . ==.o *       |',
  '|     .+ *        |',
  '|       = o       |',
  '|      . . .      |',
  '+----[SHA256]-----+',
].join('\n');

const RSA_ART = [
  '+---[RSA 2048]----+',
  '|                 |',
  '|                 |',
  '|  .     . . +    |',
  '|   +   o + + +   |',
  '|. + o . S =o...  |',
  '| o * oo.oo+.+. E.|',
  '|. = =. =...= ....|',
  '|+o +.o  ..*   .  |',
  '|+o. ...  +++     |',
  '+----[SHA256]-----+',
].join('\n');

/** SSH wire encoding helpers for building keys the tests cannot get from ssh-keygen. */
function wireString(value: string | Uint8Array): Uint8Array {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length);
  out.set(bytes, 4);
  return out;
}

function blob(...parts: (string | Uint8Array)[]): Uint8Array {
  const encoded = parts.map(wireString);
  const out = new Uint8Array(encoded.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of encoded) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const filled = (length: number, value = 0x80) => new Uint8Array(length).fill(value);

describe('parseKeys', () => {
  it('matches ssh-keygen for Ed25519, RSA and ECDSA keys', () => {
    const [ed] = parseKeys(ED25519).keys;
    expect(ed).toMatchObject({
      label: 'ED25519',
      bits: 256,
      comment: 'ada@example.com',
      sha256: 'SHA256:njFtnCGlNS0scAG78luPlDiEF52Ekq882B3ZFMshJGU',
      md5: 'MD5:a4:bf:73:31:f3:15:65:4d:ad:35:0d:3d:10:2b:3b:bc',
      randomart: ED25519_ART,
    });
    const [rsa] = parseKeys(RSA).keys;
    expect(rsa).toMatchObject({
      label: 'RSA',
      bits: 2048,
      comment: 'rsa test',
      sha256: 'SHA256:XfudQuK07Pj6pCGciT4sIVzGyy6oM1an1PVLDbjV1vw',
      md5: 'MD5:4e:4f:6b:50:18:0e:94:44:97:e7:d3:8b:ff:d1:36:bd',
      randomart: RSA_ART,
    });
    const [ec] = parseKeys(ECDSA).keys;
    expect(ec).toMatchObject({
      label: 'ECDSA',
      bits: 384,
      comment: '',
      sha256: 'SHA256:ApmnLxzYQxS6E3wqKTKMFvGZEalWwKdkpVwSWsPXmEA',
      md5: 'MD5:b0:6c:6e:67:5c:50:ed:6c:a2:52:8b:0a:20:fd:02:8e',
    });
    expect(ec?.randomart.split('\n')[0]).toBe('+---[ECDSA 384]---+');
  });

  it('fingerprints the key inside a certificate and reads the certificate', () => {
    const [cert] = parseKeys(CERT).keys;
    expect(cert?.sha256).toBe('SHA256:njFtnCGlNS0scAG78luPlDiEF52Ekq882B3ZFMshJGU');
    expect(cert?.certificate).toMatchObject({
      kind: 'user',
      keyId: 'testcert',
      principals: ['alice'],
      serial: '0',
      criticalOptions: [],
      extensions: [
        'permit-X11-forwarding',
        'permit-agent-forwarding',
        'permit-port-forwarding',
        'permit-pty',
        'permit-user-rc',
      ],
      caLabel: 'ED25519',
      caBits: 256,
    });
    expect(cert?.certificate?.caFingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    const text = JSON.stringify(fingerprintReadout(parseKeys(CERT)));
    expect(text).toContain(s.userCert);
    expect(text).toContain(s.certNote);
  });

  it('reads authorized_keys options, known_hosts hosts, comments and blank lines', () => {
    const file = [
      '# my keys',
      '',
      `from="10.0.0.1,192.168.1.0/24",command="echo hi there",no-pty ${ED25519}`,
      `github.com,140.82.121.4 ${RSA.replace(' rsa test', '')}`,
      `@cert-authority *.example.org ${ECDSA}`,
      '   ',
    ].join('\r\n');
    const { keys, problems } = parseKeys(file);
    expect(problems).toEqual([]);
    expect(keys.map((key) => [key.line, key.label, key.comment])).toEqual([
      [3, 'ED25519', 'ada@example.com'],
      [4, 'RSA', ''],
      [5, 'ECDSA', ''],
    ]);
    const readout = fingerprintReadout({ keys, problems, total: 3 });
    expect(readout.summary?.text).toBe(s.keysFound(3));
  });

  it('keeps a comment with Unicode and spaces as written', () => {
    const [key] = parseKeys(`${ED25519.replace('ada@example.com', '')}José  📎 laptop`).keys;
    expect(key?.comment).toBe('José  📎 laptop');
  });

  it('reads an RFC 4716 block with a continued comment header', () => {
    const block = [
      '---- BEGIN SSH2 PUBLIC KEY ----',
      'Comment: "a long \\',
      'comment"',
      'x-private: anything',
      'AAAAC3NzaC1lZDI1NTE5AAAAIHEfYPPomp9rESK/4pYY/O7FFMESYWlGayF+AUuBOdeG',
      '---- END SSH2 PUBLIC KEY ----',
      ECDSA,
    ].join('\n');
    const { keys } = parseKeys(block);
    expect(keys.map((key) => [key.line, key.comment, key.sha256])).toEqual([
      [1, 'a long comment', 'SHA256:njFtnCGlNS0scAG78luPlDiEF52Ekq882B3ZFMshJGU'],
      [7, '', 'SHA256:ApmnLxzYQxS6E3wqKTKMFvGZEalWwKdkpVwSWsPXmEA'],
    ]);
  });

  it('reads a large file of RFC 4716 blocks without stalling', () => {
    const one = `---- BEGIN SSH2 PUBLIC KEY ----\n${ED25519.split(' ')[1]}\n---- END SSH2 PUBLIC KEY ----\n`;
    const text = one.repeat(Math.floor((2 * 1024 * 1024) / one.length));
    const started = performance.now();
    const result = parseKeys(text);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.keys).toHaveLength(MAX_KEYS);
    expect(result.keys[1]?.line).toBe(4);
    expect(result.keys[MAX_KEYS - 1]?.line).toBe(3 * MAX_KEYS - 2);
  });

  it('handles thousands of unclosed RFC 4716 BEGIN markers in linear time', () => {
    const unclosed = '---- BEGIN SSH2 PUBLIC KEY ----\n'.repeat(20_000);
    const started = performance.now();
    expect(() => parseKeys(unclosed)).toThrow(s.nothingFound);
    expect(performance.now() - started).toBeLessThan(1000);

    const withTrailingEnd = `${unclosed}${ED25519.split(' ')[1]}\n---- END SSH2 PUBLIC KEY ----\n`;
    const started2 = performance.now();
    const parsed = parseKeys(withTrailingEnd);
    expect(performance.now() - started2).toBeLessThan(1000);
    expect(parsed.keys).toHaveLength(1);
    expect(parsed.keys[0]?.line).toBe(20_000);
  });

  it('refuses a certificate signed by another certificate, as OpenSSH does', () => {
    const raw = (...parts: Uint8Array[]) => {
      const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let offset = 0;
      for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
      }
      return out;
    };
    const certOver = (ca: Uint8Array) =>
      raw(
        wireString('ssh-ed25519-cert-v01@openssh.com'),
        wireString(filled(32)),
        wireString(filled(32)),
        new Uint8Array(8),
        Uint8Array.of(0, 0, 0, 1),
        wireString('id'),
        wireString(''),
        new Uint8Array(16),
        wireString(''),
        wireString(''),
        wireString(''),
        wireString(ca),
        wireString(''),
      );
    const plainCa = blob('ssh-ed25519', filled(32, 7));
    const line = (key: Uint8Array) => `ssh-ed25519-cert-v01@openssh.com ${bytesToBase64(key)}`;
    expect(parseKeys(line(certOver(plainCa))).keys).toHaveLength(1);
    // Without the rule, ten thousand nested certificates overflowed the stack.
    expect(() => parseKeys(line(certOver(certOver(plainCa))))).toThrow(s.truncated(1));
  });

  it('lists good keys and reports bad lines next to them', () => {
    const damaged = ED25519.replace('AAAAIHEf', 'AAAAIHE');
    const { keys, problems } = parseKeys(`${RSA}\n${damaged.slice(0, 60)}\n`);
    expect(keys).toHaveLength(1);
    expect(problems).toEqual([s.truncated(2)]);
    expect(
      JSON.stringify(fingerprintReadout(parseKeys(`${RSA}\n${damaged.slice(0, 60)}`))),
    ).toContain(s.truncated(2));
  });

  it('explains every way the input can be refused', () => {
    expect(() => parseKeys('')).toThrow(s.nothingFound);
    expect(() => parseKeys('hello world')).toThrow(s.nothingFound);
    expect(() =>
      parseKeys(
        '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjE=\n-----END OPENSSH PRIVATE KEY-----',
      ),
    ).toThrow(s.privateKey);
    expect(() =>
      parseKeys('-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA\n-----END PUBLIC KEY-----'),
    ).toThrow(s.pemKey);
    expect(() => parseKeys(ED25519.replace('ssh-ed25519 ', 'ssh-rsa '))).toThrow(
      s.typeMismatch(1, 'ssh-rsa', 'ssh-ed25519'),
    );
    const unknown = bytesToBase64(blob('ssh-quantum', filled(32)));
    expect(() => parseKeys(`ssh-quantum ${unknown}`)).toThrow(s.unknownType(1, 'ssh-quantum'));
    expect(() => parseKeys('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHEfYPPomp9rESK')).toThrow(
      s.truncated(1),
    );
  });

  it('survives a length field that claims far more data than there is', () => {
    const lying = new Uint8Array([
      0,
      0,
      0,
      11,
      ...new TextEncoder().encode('ssh-ed25519'),
      0xff,
      0xff,
      0xff,
      0xff,
    ]);
    expect(() => parseKeys(`ssh-ed25519 ${bytesToBase64(lying)}`)).toThrow(s.truncated(1));
  });

  it('caps the number of keys listed and says so', () => {
    const many = Array.from({ length: MAX_KEYS + 5 }, () => ED25519).join('\n');
    const result = parseKeys(many);
    expect(result.keys).toHaveLength(MAX_KEYS);
    expect(result.total).toBe(MAX_KEYS + 5);
    expect(JSON.stringify(fingerprintReadout(result))).toContain(s.tooMany(MAX_KEYS, MAX_KEYS + 5));
  });
});

describe('readKeyBlob', () => {
  it('sizes DSA keys by p and warns about them and about short RSA keys', () => {
    const dsa = readKeyBlob(blob('ssh-dss', filled(128), filled(20), filled(128), filled(128)));
    expect([dsa.label, dsa.bits]).toEqual(['DSA', 1024]);
    const short = readKeyBlob(
      blob('ssh-rsa', new Uint8Array([1, 0, 1]), new Uint8Array([0, ...filled(128)])),
    );
    expect([short.label, short.bits]).toEqual(['RSA', 1024]);
    const text = JSON.stringify(
      fingerprintReadout({
        keys: [
          { ...dsa, line: 1, comment: '' },
          { ...short, line: 2, comment: '' },
        ],
        problems: [],
        total: 2,
      }),
    );
    expect(text).toContain(s.onLine(1, s.dsaWeak));
    expect(text).toContain(s.onLine(2, s.rsaWeak(1024)));
  });

  it('reads hardware security key types', () => {
    const sk = readKeyBlob(blob('sk-ssh-ed25519@openssh.com', filled(32), 'ssh:'));
    expect([sk.label, sk.bits]).toEqual(['ED25519-SK', 256]);
    const skEc = readKeyBlob(
      blob('sk-ecdsa-sha2-nistp256@openssh.com', 'nistp256', filled(65), 'ssh:'),
    );
    expect([skEc.label, skEc.bits]).toEqual(['ECDSA-SK', 256]);
    expect(
      JSON.stringify(
        fingerprintReadout({ keys: [{ ...sk, line: 1, comment: '' }], problems: [], total: 1 }),
      ),
    ).toContain(s.securityKey);
  });

  it('rejects an ECDSA key whose curve does not match its type', () => {
    const wrong = bytesToBase64(blob('ecdsa-sha2-nistp256', 'nistp384', filled(97)));
    expect(() => parseKeys(`ecdsa-sha2-nistp256 ${wrong}`)).toThrow(s.truncated(1));
  });
});

describe('certificateTime', () => {
  it('formats times in UTC and names the open ends', () => {
    expect(certificateTime(0n, false)).toBe(s.always);
    expect(certificateTime(0xffff_ffff_ffff_ffffn, true)).toBe(s.forever);
    expect(certificateTime(1_800_000_000n, true)).toBe('2027-01-15T08:00:00Z');
  });
});
