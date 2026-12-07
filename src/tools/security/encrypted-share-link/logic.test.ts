import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { messages as engineMessages } from '@/engines/password-encryption';
import { ToolError } from '@/lib/errors';
import { buildLink, MAX_NOTE_BYTES, openNote, parseFragment, sealNote } from './logic';
import { s } from './strings';

const FAST = { iterations: 1000 };

async function roundTrip(note: string, password: string | null = null) {
  const fragment = await sealNote(note, password, FAST);
  const link = parseFragment(`#${fragment}`);
  if (!link) throw new Error('not parsed');
  return { fragment, link, back: await openNote(link, password) };
}

describe('sealNote and openNote', () => {
  it('round-trips plain, Unicode and multi-line notes', async () => {
    for (const note of ['hi', 'Café ☕ 日本語 🧑🏽‍💻', 'line one\nline two\r\n\ttab', s.sample]) {
      expect((await roundTrip(note)).back).toBe(note);
    }
  });

  it('round-trips a note at the size limit', async () => {
    const note = 'é'.repeat(MAX_NOTE_BYTES / 2);
    const { back, fragment } = await roundTrip(note);
    expect(back).toBe(note);
    // 4096 bytes + 28 of IV and tag, as Base64url, plus the key and prefix.
    expect(fragment.length).toBe(3 + 43 + 1 + Math.ceil(((MAX_NOTE_BYTES + 28) * 4) / 3));
  });

  it('decrypts with Web Crypto directly: AES-256-GCM with the prefix as associated data', async () => {
    const fragment = await sealNote('known', null, FAST);
    const [prefix, keyText, dataText] = fragment.split('.');
    expect(prefix).toBe('k1');
    const key = await webcrypto.subtle.importKey(
      'raw',
      Buffer.from(keyText!, 'base64url'),
      'AES-GCM',
      false,
      ['decrypt'],
    );
    const data = Buffer.from(dataText!, 'base64url');
    const plain = await webcrypto.subtle.decrypt(
      { name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: Buffer.from('k1') },
      key,
      data.subarray(12),
    );
    expect(Buffer.from(plain).toString()).toBe('known');
  });

  it('uses fresh randomness: the same note never makes the same link', async () => {
    expect(await sealNote('same', null, FAST)).not.toBe(await sealNote('same', null, FAST));
  });

  it('needs both the link and the right password', async () => {
    const { link } = await roundTrip('secret', 'correct horse');
    expect(link.needsPassword).toBe(true);
    await expect(openNote(link, 'wrong')).rejects.toThrow(engineMessages.wrongPassword);
    await expect(openNote(link, null)).rejects.toThrow(new ToolError(s.noPassword));
    // The right password with another link's key fails too.
    const other = parseFragment(await sealNote('x', null, FAST))!;
    await expect(openNote({ ...link, key: other.key }, 'correct horse')).rejects.toThrow(
      new ToolError(s.changedLink),
    );
  });

  it('detects a changed or truncated link', async () => {
    const { fragment } = await roundTrip('do not change');
    const flipped = fragment.slice(0, -2) + (fragment.endsWith('AA') ? 'BB' : 'AA');
    await expect(openNote(parseFragment(flipped)!, null)).rejects.toThrow(
      new ToolError(s.changedLink),
    );
    // A plain link relabelled as a password one does not open.
    const relabelled = parseFragment(`p1${fragment.slice(2)}`)!;
    await expect(openNote(relabelled, 'pw')).rejects.toThrow();
  });

  it('refuses empty, oversized and passwordless input', async () => {
    await expect(sealNote('  \n', null)).rejects.toThrow(new ToolError(s.emptyNote));
    await expect(sealNote('x'.repeat(MAX_NOTE_BYTES + 1), null)).rejects.toThrow(
      new ToolError(s.noteTooLong(MAX_NOTE_BYTES)),
    );
    await expect(sealNote('note', '')).rejects.toThrow(new ToolError(s.noPassword));
  });

  it('reports s.noWebCrypto instead of s.changedLink when crypto.subtle is unavailable', async () => {
    const { vi } = await import('vitest');
    const fragment = await sealNote('secret note', null, FAST);
    const link = parseFragment(`#${fragment}`)!;
    vi.stubGlobal('crypto', {});
    try {
      await expect(openNote(link, null)).rejects.toThrow(new ToolError(s.noWebCrypto));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('parseFragment', () => {
  it('ignores fragments that are not this tool’s', () => {
    expect(parseFragment('')).toBeNull();
    expect(parseFragment('#')).toBeNull();
    expect(parseFragment('#section-2')).toBeNull();
    expect(parseFragment('#__proto__')).toBeNull();
  });

  it('reports a damaged link in words', () => {
    const damaged = new ToolError(s.damagedLink);
    expect(() => parseFragment('#k1')).toThrow(damaged);
    expect(() => parseFragment('#k1.abc')).toThrow(damaged);
    expect(() => parseFragment('#k1.a!c.def')).toThrow(damaged);
    expect(() => parseFragment(`#k1.${'A'.repeat(43)}.AAAA`)).toThrow(damaged);
    expect(() => parseFragment(`#k1.${'A'.repeat(42)}.${'A'.repeat(40)}`)).toThrow(damaged);
    expect(() => parseFragment(`#k1.${'A'.repeat(43)}.${'A'.repeat(40)}.x`)).toThrow(damaged);
  });
});

describe('buildLink', () => {
  it('keeps the page and drops any query or old fragment', () => {
    expect(buildLink('https://example.com/security/encrypted-share-link/?x=1#old', 'k1.a.b')).toBe(
      'https://example.com/security/encrypted-share-link/#k1.a.b',
    );
  });
});
