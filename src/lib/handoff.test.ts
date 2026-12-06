import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  currentFileTargets,
  currentTextTargets,
  onTargetRegistered,
  registerFileTarget,
  registerTextTarget,
} from './file-targets';
import {
  answerClaims,
  CLAIM_TIMEOUT_MS,
  claimLocal,
  claimRemote,
  createToken,
  hrefWithToken,
  offerHandoff,
  OFFER_TTL_MS,
  shareOut,
  tokenFromHash,
  withdrawAllOffers,
  withdrawOffer,
  type ChannelLike,
  type Handoff,
} from './handoff';

const file = (name: string, type = '') => new File(['x'], name, { type });
const handoffOf = (...names: string[]): Handoff => ({
  items: names.map((name) => ({ file: file(name) })),
});

/** Two ends of one channel: what either posts, the other receives, as BroadcastChannel does. */
function channelPair(): [ChannelLike, ChannelLike] {
  const make = () => {
    const listeners = new Set<(event: { data: unknown }) => void>();
    const end = {
      other: null as null | { deliver: (data: unknown) => void },
      deliver: (data: unknown) => {
        for (const listener of [...listeners]) listener({ data });
      },
      postMessage: (message: unknown) => queueMicrotask(() => end.other?.deliver(message)),
      addEventListener: (_type: 'message', listener: (event: { data: unknown }) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: 'message', listener: (event: { data: unknown }) => void) => {
        listeners.delete(listener);
      },
      listeners,
    };
    return end;
  };
  const a = make();
  const b = make();
  a.other = b;
  b.other = a;
  return [a, b];
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  withdrawAllOffers();
  vi.useRealTimers();
});

describe('tokens', () => {
  it('are 128 random bits in hex, different every time', () => {
    const tokens = new Set(Array.from({ length: 200 }, createToken));
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(token).toMatch(/^[0-9a-f]{32}$/);
  });

  it('travel in the fragment of a link and nowhere else', () => {
    const token = createToken();
    const href = hrefWithToken('/pdf/merge-pdf/', token);
    expect(href).toBe(`/pdf/merge-pdf/#h=${token}`);
    expect(new URL(href, 'https://example.org').search).toBe('');
    expect(tokenFromHash(new URL(href, 'https://example.org').hash)).toBe(token);
    // A link that already has a fragment gets ours instead.
    expect(hrefWithToken('/calc/tip/#bill=20', token)).toBe(`/calc/tip/#h=${token}`);
  });

  it('are read back only when the fragment is exactly a token', () => {
    const token = createToken();
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash('#bill=20')).toBeNull();
    expect(tokenFromHash(`#h=${token}x`)).toBeNull();
    expect(tokenFromHash(`#h=${token.slice(1)}`)).toBeNull();
    expect(tokenFromHash(`#h=${token.toUpperCase()}`)).toBe(/[a-f]/.test(token) ? null : token);
    expect(tokenFromHash(`#x=1&h=${token}`)).toBeNull();
    expect(tokenFromHash('#h=<script>alert(1)</script>')).toBeNull();
  });

  it('carry nothing about the files they stand for', () => {
    const token = offerHandoff(() => handoffOf('tax-return-2026.pdf'));
    expect(token).not.toContain('tax');
    expect(token).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('offers held by a page', () => {
  it('hand over the files behind a token, asking for them at claim time', () => {
    let current = handoffOf('a.pdf', 'b.pdf');
    const token = offerHandoff(() => current);
    expect(claimLocal(token)?.items.map((item) => item.file.name)).toEqual(['a.pdf', 'b.pdf']);
    current = handoffOf('b.pdf');
    expect(claimLocal(token)?.items.map((item) => item.file.name)).toEqual(['b.pdf']);
  });

  it('give nothing for a token they do not know, or that is not a token', () => {
    offerHandoff(() => handoffOf('a.pdf'));
    expect(claimLocal(createToken())).toBeNull();
    expect(claimLocal('')).toBeNull();
    expect(claimLocal('__proto__')).toBeNull();
    expect(claimLocal('constructor')).toBeNull();
  });

  it('give nothing when there is nothing left to give', () => {
    expect(claimLocal(offerHandoff(() => null))).toBeNull();
    expect(claimLocal(offerHandoff(() => ({ items: [] })))).toBeNull();
    expect(claimLocal(offerHandoff(() => ({ items: [], text: 'pasted' })))?.text).toBe('pasted');
  });

  it('expire after ten minutes', () => {
    const token = offerHandoff(() => handoffOf('a.pdf'));
    vi.advanceTimersByTime(OFFER_TTL_MS - 1);
    expect(claimLocal(token)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(claimLocal(token)).toBeNull();
  });

  it('can be withdrawn, one or all', () => {
    const first = offerHandoff(() => handoffOf('a.pdf'));
    const second = offerHandoff(() => handoffOf('b.pdf'));
    const third = offerHandoff(() => handoffOf('c.pdf'));
    withdrawOffer(first);
    withdrawOffer(first);
    expect(claimLocal(first)).toBeNull();
    expect(claimLocal(second)).not.toBeNull();
    withdrawAllOffers();
    expect(claimLocal(second)).toBeNull();
    expect(claimLocal(third)).toBeNull();
    // A withdrawn offer's timer is gone with it.
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('between tabs', () => {
  it('hands the File objects to the tab that asks with the right token', async () => {
    const [holder, asker] = channelPair();
    const token = offerHandoff(() => ({
      items: [{ file: file('a.jpg', 'image/jpeg'), relativePath: 'Photos/a.jpg' }],
    }));
    const stop = answerClaims(holder);
    const claimed = claimRemote(asker, token);
    await vi.advanceTimersByTimeAsync(0);
    const handoff = await claimed;
    expect(handoff?.items).toHaveLength(1);
    expect(handoff?.items[0]?.file).toBeInstanceOf(File);
    expect(handoff?.items[0]?.file.name).toBe('a.jpg');
    expect(handoff?.items[0]?.relativePath).toBe('Photos/a.jpg');
    stop();
  });

  it('carries pasted text the same way', async () => {
    const [holder, asker] = channelPair();
    const token = offerHandoff(() => ({ items: [], text: '{"a":1}' }));
    answerClaims(holder);
    const claimed = claimRemote(asker, token);
    await vi.advanceTimersByTimeAsync(0);
    expect((await claimed)?.text).toBe('{"a":1}');
  });

  it('gives up after three seconds when the page that held the files is gone', async () => {
    const [, asker] = channelPair();
    const claimed = claimRemote(asker, createToken());
    let settled = false;
    void claimed.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(CLAIM_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await claimed).toBeNull();
  });

  it('stays silent for a token it does not hold, so the asker learns nothing', async () => {
    const [holder, asker] = channelPair();
    offerHandoff(() => handoffOf('secret.pdf'));
    answerClaims(holder);
    const posted = vi.spyOn(holder, 'postMessage');
    const claimed = claimRemote(asker, createToken());
    await vi.advanceTimersByTimeAsync(CLAIM_TIMEOUT_MS);
    expect(await claimed).toBeNull();
    expect(posted).not.toHaveBeenCalled();
  });

  it('ignores an answer meant for another request, and anything malformed', async () => {
    const [holder, asker] = channelPair();
    const claimed = claimRemote(asker, createToken());
    for (const message of [
      null,
      'files',
      { type: 'files' },
      { type: 'files', nonce: 'someone-else', handoff: handoffOf('x.pdf') },
      { type: 'claim', token: 'x', nonce: 'y' },
    ]) {
      holder.postMessage(message);
    }
    await vi.advanceTimersByTimeAsync(CLAIM_TIMEOUT_MS);
    expect(await claimed).toBeNull();
  });

  it('refuses an answer with the right nonce and the wrong shape', async () => {
    const [holder, asker] = channelPair();
    // A page of this site that echoes the nonce back with things that are not files.
    holder.addEventListener('message', (event) => {
      const nonce = (event.data as { nonce: string }).nonce;
      holder.postMessage({ type: 'files', nonce, handoff: { items: [{ file: 'not a file' }] } });
    });
    const claimed = claimRemote(asker, createToken());
    await vi.advanceTimersByTimeAsync(0);
    expect(await claimed).toBeNull();
  });

  it('never asks with something that is not a token', async () => {
    const [, asker] = channelPair();
    const posted = vi.spyOn(asker, 'postMessage');
    expect(await claimRemote(asker, '../../etc/passwd')).toBeNull();
    expect(posted).not.toHaveBeenCalled();
  });

  it('stops answering and stops listening when told to', async () => {
    const [holder, asker] = channelPair();
    const token = offerHandoff(() => handoffOf('a.pdf'));
    const stop = answerClaims(holder);
    stop();
    const claimed = claimRemote(asker, token);
    await vi.advanceTimersByTimeAsync(CLAIM_TIMEOUT_MS);
    expect(await claimed).toBeNull();
    // The asker's own listener is removed once it has its answer or has given up.
    expect((asker as unknown as { listeners: Set<unknown> }).listeners.size).toBe(0);
  });

  it('answers the same token again, so one set can be opened in several tabs', async () => {
    const [holder, asker] = channelPair();
    const token = offerHandoff(() => handoffOf('a.pdf'));
    answerClaims(holder);
    for (let round = 0; round < 3; round += 1) {
      const claimed = claimRemote(asker, token);
      await vi.advanceTimersByTimeAsync(0);
      expect((await claimed)?.items).toHaveLength(1);
    }
  });
});

describe('sharing files out on the receiving page', () => {
  const pdf = file('a.pdf', 'application/pdf');
  const pdf2 = file('b.pdf', 'application/pdf');
  const jpg = file('c.jpg', 'image/jpeg');
  const any = { accept: [], multiple: true };

  it('gives everything to a target that takes anything', () => {
    expect(shareOut([pdf, jpg], [any])).toEqual({ taken: [[pdf, jpg]], left: [] });
  });

  it('gives a target only what it accepts and leaves the rest', () => {
    const result = shareOut(
      [pdf, jpg, pdf2],
      [{ accept: ['application/pdf', '.pdf'], multiple: true }],
    );
    expect(result.taken).toEqual([[pdf, pdf2]]);
    expect(result.left).toEqual([jpg]);
  });

  it('gives a single-file target one file', () => {
    const result = shareOut([pdf, pdf2], [{ accept: ['.pdf'], multiple: false }]);
    expect(result).toEqual({ taken: [[pdf]], left: [pdf2] });
  });

  it('gives two single-file targets one each, in page order', () => {
    const one = { accept: [], multiple: false };
    expect(shareOut([pdf, pdf2, jpg], [one, one])).toEqual({ taken: [[pdf], [pdf2]], left: [jpg] });
  });

  it('matches by extension when the browser reported no type', () => {
    const untyped = file('scan.PDF');
    expect(
      shareOut([untyped], [{ accept: ['application/pdf', '.pdf'], multiple: true }]).taken,
    ).toEqual([[untyped]]);
  });

  it('leaves everything when there is nowhere to put it', () => {
    expect(shareOut([pdf, jpg], [])).toEqual({ taken: [], left: [pdf, jpg] });
    expect(shareOut([], [any])).toEqual({ taken: [[]], left: [] });
  });

  it('shares out two thousand files without fuss', () => {
    const many = Array.from({ length: 2000 }, (_, index) =>
      file(`${index}.pdf`, 'application/pdf'),
    );
    const started = performance.now();
    const result = shareOut(many, [
      { accept: ['.jpg'], multiple: true },
      { accept: ['.pdf'], multiple: true },
    ]);
    expect(result.taken[1]).toHaveLength(2000);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe('the target list', () => {
  it('keeps targets in the order they registered and forgets them when asked', () => {
    const first = {
      toolId: 'pdf/merge-pdf',
      accept: [],
      multiple: true,
      paste: true,
      takeFiles: vi.fn(),
    };
    const second = { ...first, multiple: false };
    const removeFirst = registerFileTarget(first);
    const removeSecond = registerFileTarget(second);
    expect(currentFileTargets()).toEqual([first, second]);
    removeFirst();
    removeFirst();
    expect(currentFileTargets()).toEqual([second]);
    removeSecond();
    expect(currentFileTargets()).toEqual([]);
  });

  it('tells listeners when a target arrives, until they stop listening', () => {
    const listener = vi.fn();
    const stop = onTargetRegistered(listener);
    const remove = registerTextTarget({ toolId: undefined, takeText: vi.fn() });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(currentTextTargets()).toHaveLength(1);
    remove();
    stop();
    registerFileTarget({
      toolId: undefined,
      accept: [],
      multiple: true,
      paste: true,
      takeFiles: vi.fn(),
    })();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(currentTextTargets()).toEqual([]);
  });
});
