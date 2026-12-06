/**
 * Moving files from the launcher into a tool, without copying or storing them.
 *
 * Three ways a hand-off can end, all from one link:
 *
 *   same page   The link is followed inside the app. The files are still in
 *               this page's memory and are claimed by the token in the link.
 *   new tab     The link is opened elsewhere. The new page asks, over a
 *               BroadcastChannel, for the files behind the token, and the page
 *               that holds them answers with the File objects themselves.
 *   nobody      The page was loaded afresh and no page answers. Files cannot
 *               survive that, and nothing was stored to bring them back, so
 *               the caller says so and offers to choose them again.
 *
 * The token is 128 random bits. It names an offer and carries no file name,
 * size, type or content; it travels only in the link's fragment, which a
 * browser never sends to a server, and is removed from the address at once.
 * Nothing here touches storage. Framework-free.
 */
import type { FileTarget } from './file-targets';
import { matchesAccept } from './files';

export type HandoffItem = { file: File; relativePath?: string };

export type Handoff = {
  items: HandoffItem[];
  /** Pasted text, for a hand-off that is text and not files. */
  text?: string;
};

/** How long an unclaimed offer is kept. */
export const OFFER_TTL_MS = 10 * 60_000;
/** How long a new tab waits for the page that holds the files to answer. */
export const CLAIM_TIMEOUT_MS = 3000;
export const HANDOFF_CHANNEL = 'file-handoff';

const TOKEN = /^[0-9a-f]{32}$/;
const HASH = /^#h=([0-9a-f]{32})$/;

export function createToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** `/pdf/merge-pdf/` plus a token: the address a suggestion links to. */
export function hrefWithToken(path: string, token: string): string {
  return `${path.split('#', 1)[0] ?? path}#h=${token}`;
}

/** The token in an address fragment, or null. Anything else in the fragment is not ours. */
export function tokenFromHash(hash: string): string | null {
  return HASH.exec(hash)?.[1] ?? null;
}

/* ----------------------------------------------------------------------- */
/* Offers held by this page                                                 */
/* ----------------------------------------------------------------------- */

type Offer = { provide: () => Handoff | null; timer: ReturnType<typeof setTimeout> };

const offers = new Map<string, Offer>();

/**
 * Makes files claimable by a token for the next ten minutes. `provide` is
 * asked for them at claim time, so the offer follows what the person still
 * has selected; it may return null when there is nothing left to give.
 */
export function offerHandoff(provide: () => Handoff | null): string {
  const token = createToken();
  const timer = setTimeout(() => offers.delete(token), OFFER_TTL_MS);
  offers.set(token, { provide, timer });
  return token;
}

/** Whether a token still names an offer this page holds. */
export function isOffered(token: string): boolean {
  return offers.has(token);
}

export function withdrawOffer(token: string): void {
  const offer = offers.get(token);
  if (!offer) return;
  clearTimeout(offer.timer);
  offers.delete(token);
}

export function withdrawAllOffers(): void {
  for (const token of [...offers.keys()]) withdrawOffer(token);
}

/** The files behind a token this page holds, or null. The offer stays until withdrawn. */
export function claimLocal(token: string): Handoff | null {
  if (!TOKEN.test(token)) return null;
  const handoff = offers.get(token)?.provide() ?? null;
  return handoff && (handoff.items.length > 0 || handoff.text !== undefined) ? handoff : null;
}

/* ----------------------------------------------------------------------- */
/* Between tabs                                                             */
/* ----------------------------------------------------------------------- */

/** The part of BroadcastChannel this needs, so tests can stand in a pair of them. */
export type ChannelLike = {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
};

type ClaimMessage = { type: 'claim'; token: string; nonce: string };
type FilesMessage = { type: 'files'; nonce: string; handoff: Handoff };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isHandoff(value: unknown): value is Handoff {
  if (!isRecord(value) || !Array.isArray(value.items)) return false;
  if (value.text !== undefined && typeof value.text !== 'string') return false;
  return value.items.every(
    (item: unknown) =>
      isRecord(item) &&
      typeof File !== 'undefined' &&
      item.file instanceof File &&
      (item.relativePath === undefined || typeof item.relativePath === 'string'),
  );
}

/**
 * Answers other tabs that ask for an offer this page holds. Returns the
 * function that stops answering. A request with a token this page does not
 * hold is ignored: another tab may hold it, and silence tells the asker nothing.
 */
export function answerClaims(channel: ChannelLike): () => void {
  const onMessage = (event: { data: unknown }) => {
    const message = event.data;
    if (!isRecord(message) || message.type !== 'claim') return;
    const { token, nonce } = message as Partial<ClaimMessage>;
    if (typeof token !== 'string' || typeof nonce !== 'string') return;
    const handoff = claimLocal(token);
    if (!handoff) return;
    const reply: FilesMessage = { type: 'files', nonce, handoff };
    channel.postMessage(reply);
  };
  channel.addEventListener('message', onMessage);
  return () => channel.removeEventListener('message', onMessage);
}

/**
 * Asks other tabs for the files behind a token. Resolves with them, or with
 * null when nobody answers in time (the page that held them is gone).
 */
export function claimRemote(
  channel: ChannelLike,
  token: string,
  timeoutMs = CLAIM_TIMEOUT_MS,
): Promise<Handoff | null> {
  if (!TOKEN.test(token)) return Promise.resolve(null);
  const nonce = createToken();
  return new Promise((resolve) => {
    const finish = (result: Handoff | null) => {
      clearTimeout(timer);
      channel.removeEventListener('message', onMessage);
      resolve(result);
    };
    const onMessage = (event: { data: unknown }) => {
      const message = event.data;
      if (!isRecord(message) || message.type !== 'files' || message.nonce !== nonce) return;
      // Other pages of this site can post here: take only what has the right shape.
      finish(isHandoff(message.handoff) ? message.handoff : null);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    channel.addEventListener('message', onMessage);
    const claim: ClaimMessage = { type: 'claim', token, nonce };
    channel.postMessage(claim);
  });
}

/* ----------------------------------------------------------------------- */
/* Sharing files out on the receiving page                                  */
/* ----------------------------------------------------------------------- */

export type Shares = {
  /** What each target gets, in the order the targets were given. */
  taken: File[][];
  /** Files no target took. */
  left: File[];
};

/**
 * Shares files out among a page's file targets. Each target, in page order,
 * takes what it accepts from what is left: all of it, or one file when it
 * works on a single file. Two single-file targets (a "before" and an "after")
 * so get one each.
 */
export function shareOut(
  files: readonly File[],
  targets: readonly Pick<FileTarget, 'accept' | 'multiple'>[],
): Shares {
  let left = [...files];
  const taken = targets.map((target) => {
    const fitting = left.filter((file) => matchesAccept(file, target.accept));
    const chosen = target.multiple ? fitting : fitting.slice(0, 1);
    const gone = new Set(chosen);
    left = left.filter((file) => !gone.has(file));
    return chosen;
  });
  return { taken, left };
}
