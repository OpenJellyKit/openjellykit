import { describe, expect, it } from 'vitest';
import { encryptBytes, messages as engine } from '@/engines/password-encryption';
import {
  capacityBytes,
  embed,
  ENVELOPE_BYTES,
  extract,
  FLAG_ENCRYPTED,
  hideMessage,
  messageCapacity,
  OVERHEAD,
  pack,
  revealMessage,
} from './logic';
import { s } from './strings';

// Keep key derivation cheap in tests; the tool uses the engine's default.
const FAST = { iterations: 1000 };

/** Opaque RGBA pixels with varied colours, like a photo. */
function image(width: number, height: number, seed = 1): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  let state = seed;
  for (let index = 0; index < pixels.length; index += 1) {
    state = (state * 1103515245 + 12345) >>> 0;
    pixels[index] = index % 4 === 3 ? 255 : state >>> 24;
  }
  return pixels;
}

describe('hide and reveal', () => {
  it('round-trips plain text, changing each colour value by at most one', async () => {
    const original = image(64, 64);
    const hidden = await hideMessage(original, 'Meet at the old bridge at noon.', '');
    for (let index = 0; index < original.length; index += 1) {
      expect(Math.abs((hidden[index] ?? 0) - (original[index] ?? 0))).toBeLessThanOrEqual(1);
    }
    expect(await revealMessage(hidden, '')).toEqual({
      text: 'Meet at the old bridge at noon.',
      encrypted: false,
    });
  });

  it('round-trips Unicode: accents, other scripts, emoji and line breaks', async () => {
    const message = 'Café — 東京で会いましょう 👩‍💻\nсекрет\r\n\u0000end';
    const hidden = await hideMessage(image(80, 80), message, '');
    expect((await revealMessage(hidden, '')).text).toBe(message);
  });

  it('encrypts with a password and needs it to reveal', async () => {
    const hidden = await hideMessage(image(80, 80), 'top secret', 'hunter2', FAST);
    expect(extract(hidden)?.flags).toBe(FLAG_ENCRYPTED);
    expect(new TextDecoder().decode(extract(hidden)?.payload)).not.toContain('top secret');
    await expect(revealMessage(hidden, '')).rejects.toThrow(s.needsPassword);
    await expect(revealMessage(hidden, 'hunter3', FAST)).rejects.toThrow(engine.wrongPassword);
    expect(await revealMessage(hidden, 'hunter2', FAST)).toEqual({
      text: 'top secret',
      encrypted: true,
    });
  });

  it('ignores a password when the message was hidden without one', async () => {
    const hidden = await hideMessage(image(32, 32), 'plain', '');
    expect(await revealMessage(hidden, 'unused')).toEqual({ text: 'plain', encrypted: false });
  });

  it('skips pixels that are not fully opaque and never changes alpha', async () => {
    const pixels = image(40, 40);
    for (let index = 3; index < pixels.length; index += 8) pixels[index] = 128;
    const hidden = await hideMessage(pixels, 'half transparent', '');
    for (let index = 0; index < pixels.length; index += 4) {
      expect(hidden[index + 3]).toBe(pixels[index + 3]);
      if (pixels[index + 3] !== 255) {
        expect(hidden.subarray(index, index + 3)).toEqual(pixels.subarray(index, index + 3));
      }
    }
    expect((await revealMessage(hidden, '')).text).toBe('half transparent');
  });

  it('refuses an empty message and one that does not fit', async () => {
    await expect(hideMessage(image(8, 8), '', '')).rejects.toThrow(s.enterMessage);
    // 8 × 8 opaque pixels hold 24 bytes, 13 of which are overhead.
    expect(capacityBytes(image(8, 8))).toBe(24 - OVERHEAD);
    await expect(hideMessage(image(8, 8), 'x'.repeat(12), '')).rejects.toThrow(s.tooLong(12, 11));
    expect((await revealMessage(await hideMessage(image(8, 8), 'x'.repeat(11), ''), '')).text).toBe(
      'x'.repeat(11),
    );
    const transparent = new Uint8ClampedArray(64 * 4);
    expect(capacityBytes(transparent)).toBe(0);
    await expect(hideMessage(transparent, 'a', '')).rejects.toThrow(s.tooLong(1, 0));
  });

  it('handles a large image and a long message quickly', async () => {
    const pixels = image(1000, 1000);
    const message = 'λ'.repeat(150_000);
    const started = Date.now();
    const hidden = await hideMessage(pixels, message, '');
    expect((await revealMessage(hidden, '')).text).toBe(message);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('extract', () => {
  it('finds nothing in an ordinary image or an empty one', async () => {
    expect(extract(image(50, 50))).toBeNull();
    expect(extract(new Uint8ClampedArray(0))).toBeNull();
    await expect(revealMessage(image(50, 50), '')).rejects.toThrow(s.noMessage);
  });

  it('detects damage such as recompression flipping low bits', async () => {
    const hidden = await hideMessage(image(64, 64), 'fragile', '');
    const damaged = new Uint8ClampedArray(hidden);
    // Flip the lowest bit of a channel inside the payload, after the 9-byte header.
    const payloadChannel = 9 * 8 + 3;
    const pixel = Math.floor(payloadChannel / 3) * 4 + (payloadChannel % 3);
    damaged[pixel] = (damaged[pixel] ?? 0) ^ 1;
    expect(extract(damaged)).toBeNull();
  });

  it('distrusts a header that claims more data than the image holds', () => {
    const lying = pack(new Uint8Array(4), 0);
    new DataView(lying.buffer).setUint32(5, 0xffffffff);
    expect(extract(embed(image(32, 32), lying))).toBeNull();
  });

  it('rejects hidden bytes that are not valid UTF-8 text', async () => {
    const bytes = embed(image(32, 32), pack(Uint8Array.of(0xff, 0xfe, 0xfd), 0));
    await expect(revealMessage(bytes, '')).rejects.toThrow(s.noMessage);
  });
});

describe('messageCapacity', () => {
  it('subtracts exactly what the encryption envelope adds', async () => {
    const envelope = await encryptBytes(new Uint8Array(123), 'pw', { kind: 'text' }, FAST);
    expect(envelope.length - 123).toBe(ENVELOPE_BYTES);
    expect(messageCapacity(1000, false)).toBe(1000);
    expect(messageCapacity(1000, true)).toBe(1000 - ENVELOPE_BYTES);
    expect(messageCapacity(10, true)).toBe(0);
  });
});

describe('copy', () => {
  it('states the message length the field really allows', async () => {
    const [{ default: meta }, { fields }] = await Promise.all([
      import('./meta'),
      import('./options'),
    ]);
    const answer = meta.faq?.find((item) => item.q.startsWith('How long'))?.a ?? '';
    const cap = (fields.message.maxLength ?? 0).toLocaleString('en-US');
    expect(answer).toContain(`${cap} characters`);
    expect(answer).not.toContain('370,000 characters');
  });
});
