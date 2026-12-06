import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { identifyHash, inspect, MAX_LINE_LENGTH, MAX_LINES, splitLines } from './logic';
import { s } from './strings';

const digest = (algorithm: string, encoding: 'hex' | 'base64' = 'hex') =>
  createHash(algorithm).update('hello').digest(encoding);

const first = (text: string) => identifyHash(text).candidates[0]?.name;
const names = (text: string) => identifyHash(text).candidates.map((c) => c.name);

describe('plain digests in hex', () => {
  it('ranks by length, using real digests from node:crypto', () => {
    expect(first(digest('md5'))).toBe(s.md5);
    expect(first(digest('sha1'))).toBe(s.sha1);
    expect(first(digest('sha224'))).toBe(s.sha224);
    expect(first(digest('sha256'))).toBe(s.sha256);
    expect(first(digest('sha384'))).toBe(s.sha384);
    expect(first(digest('sha512'))).toBe(s.sha512);
  });

  it('lists the other algorithms of the same length', () => {
    expect(names(digest('sha3-256'))).toEqual(
      expect.arrayContaining([s.sha256, s.sha3_256, s.keccak256, s.blake2s]),
    );
    expect(names(digest('ripemd160'))).toContain(s.ripemd160);
    expect(names(digest('sha512'))).toContain(s.whirlpool);
  });

  it('reports size and encoding', () => {
    const id = identifyHash(digest('sha256'));
    expect(id).toMatchObject({ bits: 256, encoding: 'hex', length: 64 });
    expect(id.notes).toContain(s.weakNote);
  });

  it('treats capitals as LM or NT hash territory', () => {
    const id = identifyHash('31D6CFE0D16AE931B73C59D7E0C089C0');
    expect(id.encoding).toBe('hexUpper');
    expect(id.candidates.find((c) => c.name === s.ntlm)?.likelihood).toBe('high');
    expect(names('31D6CFE0D16AE931B73C59D7E0C089C0')).toContain(s.lm);
  });

  it('ignores a 0x prefix', () => {
    const id = identifyHash(`0x${digest('sha1')}`);
    expect(id.candidates[0]?.name).toBe(s.sha1);
    expect(id.ignoredPrefix).toBe('0x');
    expect(id.length).toBe(40);
  });

  it('recognises checksums at 8 hex digits', () => {
    expect(first('3610a686')).toBe(s.crc32);
  });

  it('recognises an LM:NT pair', () => {
    expect(first('aad3b435b51404eeaad3b435b51404ee:31d6cfe0d16ae931b73c59d7e0c089c0')).toBe(
      s.lmNtPair,
    );
  });

  it('rejects odd lengths and lengths no digest has', () => {
    expect(names('abc')).toEqual([]);
    expect(names('a'.repeat(62))).toEqual([]);
    expect(names('a'.repeat(33))).toEqual([]);
  });
});

describe('plain digests in Base64', () => {
  it('works out the byte length, a step less sure than hex', () => {
    const id = identifyHash(digest('sha256', 'base64'));
    expect(id.encoding).toBe('base64');
    expect(id.bits).toBe(256);
    expect(id.candidates[0]).toMatchObject({ name: s.sha256, likelihood: 'medium' });
    expect(first(digest('md5', 'base64'))).toBe(s.md5);
  });

  it('reads Base64url without padding', () => {
    const url = createHash('sha256').update('hi').digest('base64url');
    if (/[-_]/.test(url)) expect(identifyHash(url).encoding).toBe('base64url');
    expect(identifyHash('LPJNul-wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ').bits).toBe(256);
  });

  it('names a Subresource Integrity value', () => {
    const sri = `sha384-${digest('sha384', 'base64')}`;
    expect(first(sri)).toBe(s.sri(s.sha384));
  });
});

describe('password hash formats', () => {
  it('reads bcrypt and its cost', () => {
    const id = identifyHash('$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW');
    expect(id.candidates).toEqual([
      expect.objectContaining({ name: s.bcrypt, likelihood: 'high' }),
    ]);
    expect(id.params.find((p) => p.label === s.cost)?.value).toBe(s.costRounds(12, '4,096'));
    expect(id.notes).toContain(s.saltedNote);
  });

  it('refuses a bcrypt string of the wrong length', () => {
    expect(first('$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMU')).not.toBe(s.bcrypt);
  });

  it('reads Argon2 parameters', () => {
    const id = identifyHash(
      '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$RdescudvJCsgt3ub+b+dWRWJTmaaJObG',
    );
    expect(id.candidates[0]?.name).toBe(s.argon2('id'));
    const value = (label: string) => id.params.find((p) => p.label === label)?.value;
    expect(value(s.memory)).toBe(s.memoryKib('65,536', '64'));
    expect(value(s.iterations)).toBe('3');
    expect(value(s.parallelism)).toBe('4');
    expect(value(s.saltLength)).toBe(s.bytes(8));
    expect(value(s.hashLength)).toBe(s.bytes(24));
    expect(first('argon2$argon2id$v=19$m=102400,t=2,p=8$c29tZXNhbHQ$AAAAAAAAAAAAAAAAAAAAAA')).toBe(
      s.djangoArgon2,
    );
  });

  it('reads the crypt family', () => {
    expect(first('$1$saltsalt$qjXMvbEw8oaL.CzflDugX/')).toBe(s.md5crypt);
    expect(first('$apr1$71850310$gh9m4xcAn3MGxogwX/ztb.')).toBe(s.apr1);
    expect(
      first('$5$rounds=5000$toolongsaltstrin$Un/5jzAHMgOGZ5.mWJpuVolil07guHPvOW8mGRcvxa5'),
    ).toBe(s.sha256crypt);
    const sha512 =
      '$6$saltstring$svn8UoSVapNtMuq1ukKS4tPQd8iKwSMHWjl/O817G3uBnIFNjnQJuesI68u4OTLiBFdcbYEdFCoEOfaS35inz1';
    expect(first(sha512)).toBe(s.sha512crypt);
    expect(identifyHash(sha512).params[0]?.value).toBe(s.defaultRounds('5,000'));
    expect(first('$P$984478476IagS59wHZvyQMArzfx58u.')).toBe(s.phpass);
    expect(first('$y$j9T$F5Jx5fExrKuPp53xLKQ..1$X3DX6M94c7o.9agCG9G317fhZg9SqC.5i5rd.RhAtQ7')).toBe(
      s.yescrypt,
    );
    expect(
      first(
        '$scrypt$ln=16,r=8,p=1$aM15713r3Xsvxbi31lqr1Q$nFNh2CVHVjNldFVKDHDlm4CbdRSCdEBsjjJxD+iCs5E',
      ),
    ).toBe(s.scrypt);
  });

  it('reads framework and database formats', () => {
    const django =
      'pbkdf2_sha256$870000$2pgCpmCgyPfrwpu2kFWo7M$Yp1+4X0LXmoBcGmoXJjFXJiJtrPHvMpQ1jl5DN7aJQo=';
    expect(first(django)).toBe(s.djangoPbkdf2('SHA256'));
    expect(identifyHash(django).params[0]?.value).toBe('870,000');
    expect(first('*2470C0C06DEE42FD1618BB99005ADCA2EC9D1E19')).toBe(s.mysql41);
    expect(first(`md5${digest('md5')}`)).toBe(s.postgresMd5);
    const salt = Buffer.from('8bytesal');
    const ssha = `{SSHA}${Buffer.concat([createHash('sha1').update('pw').update(salt).digest(), salt]).toString('base64')}`;
    expect(first(ssha)).toBe(s.ldap('SSHA'));
    expect(identifyHash(ssha).params[0]?.value).toBe(s.bytes(8));
    expect(identifyHash(ssha).bits).toBe(160);
    // A body too short to hold the digest, or the wrong size for an unsalted one, has no size.
    expect(identifyHash('{SSHA}abcd').bits).toBeUndefined();
    const long = `{SHA256}${Buffer.alloc(40, 7).toString('base64')}`;
    expect(identifyHash(long).bits).toBeUndefined();
    expect(identifyHash(long).params).toEqual([]);
    expect(
      first(
        'SCRAM-SHA-256$4096:c2FsdHNhbHQ=$c3RvcmVkS2V5c3RvcmVkS2V5c3RvcmVkS2V5c3Q=:c2VydmVyS2V5c2VydmVyS2V5c2VydmVyS2V5c2U=',
      ),
    ).toBe(s.postgresScram);
  });

  it('calls a 13-character crypt string DES crypt', () => {
    expect(first('rl0uE2/ZmJXBg')).toBe(s.descrypt);
  });
});

describe('things that are not hashes', () => {
  it('spots a JSON Web Token', () => {
    const id = identifyHash(
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.4bTrhJ-4xS6x9KM2VYZ9Hm4ptFj6ZDaJdNk8ttd2uXk',
    );
    expect(id.jwt).toBe(true);
    expect(id.candidates).toEqual([]);
  });

  it('says so for prose, Unicode and emoji', () => {
    for (const text of ['hello world', 'überprüfen', '🔒🔒🔒🔒', 'дайджест']) {
      const id = identifyHash(text);
      expect(id.candidates).toEqual([]);
      expect(id.notes).toContain(s.notHashNote);
    }
  });

  it('does not treat __proto__ as anything', () => {
    expect(identifyHash('__proto__').candidates).toEqual([]);
    expect(identifyHash('{__proto__}x').candidates).toEqual([]);
    expect(identifyHash('$constructor$prototype').candidates).toEqual([]);
  });
});

describe('inspect', () => {
  it('gives a detailed readout for one hash', () => {
    const readout = inspect(`  ${digest('sha256')}  `);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.oneOf(s.sha256, 6) });
    expect(readout.sections[0]).toMatchObject({ kind: 'rows', title: s.candidates });
  });

  it('reads well with a single other candidate', () => {
    // It used to say "or one of 1 other format".
    expect(inspect(digest('sha1')).summary?.text).toBe('Most likely SHA-1, or one other format');
    expect(s.oneOf(s.sha256, 6)).toBe('Most likely SHA-256, or one of 6 other formats');
  });

  it('says plainly when nothing matches', () => {
    expect(inspect('not a hash').summary).toEqual({ tone: 'warn', text: s.unknown });
  });

  it('gives one row per line for several hashes', () => {
    const readout = inspect(s.sample);
    expect(readout.summary?.text).toBe(s.identifiedOf(3, 3));
    const table = readout.sections[0];
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    expect(table.rows.map((r) => r[2])).toEqual([s.bcrypt, s.md5, s.sha256]);
    expect(table.rows[0]?.[1]).toBe(s.truncated('$2b$12$R9h/cIPz0', '2t0jWMUW'));
  });

  it('refuses empty input, too many lines and absurd lines', () => {
    expect(() => inspect('')).toThrow(s.empty);
    expect(() => inspect(' \n \n')).toThrow(s.empty);
    expect(() => splitLines('a\n'.repeat(MAX_LINES + 1))).toThrow(s.tooManyLines(MAX_LINES));
    expect(() => inspect(`ok\n${'a'.repeat(MAX_LINE_LENGTH + 1)}`)).toThrow(
      s.lineTooLong(2, MAX_LINE_LENGTH),
    );
  });

  it('handles the largest allowed paste quickly', () => {
    const text = Array.from({ length: MAX_LINES }, (_, i) =>
      createHash('sha1').update(String(i)).digest('hex'),
    ).join('\n');
    const started = performance.now();
    const readout = inspect(text);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(readout.summary?.text).toBe(s.identifiedOf(MAX_LINES, MAX_LINES));
  });

  it('is not slowed by a long run of dollar signs', () => {
    const started = performance.now();
    identifyHash('$'.repeat(MAX_LINE_LENGTH));
    identifyHash(`$argon2id$${'m=1,'.repeat(200)}`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
