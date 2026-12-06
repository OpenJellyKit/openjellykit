import { describe, expect, it } from 'vitest';
import { analyticsFlag } from '../../next.config';
import {
  narrowReferrer,
  redactEvent,
  referrerIsBare,
  routePattern,
  stripAddress,
  stripReferrer,
} from './analytics';

describe('stripAddress', () => {
  it('removes the query string and the fragment', () => {
    expect(
      stripAddress('https://example.org/calc/unit-converter/?utm_source=x#from=km&value=42'),
    ).toBe('https://example.org/calc/unit-converter/');
  });

  it('removes a fragment on its own, including one that looks like a query', () => {
    expect(
      stripAddress('https://example.org/business/loan-calculator/#amount=250000&rate=4.1'),
    ).toBe('https://example.org/business/loan-calculator/');
    expect(stripAddress('https://example.org/a/#?secret=1')).toBe('https://example.org/a/');
  });

  it('removes a query string on its own', () => {
    expect(stripAddress('https://example.org/?q=my+search')).toBe('https://example.org/');
  });

  it('leaves a bare address unchanged', () => {
    expect(stripAddress('https://example.org/pdf/merge-pdf/')).toBe(
      'https://example.org/pdf/merge-pdf/',
    );
    expect(stripAddress('http://localhost:4173/')).toBe('http://localhost:4173/');
  });

  it('drops credentials embedded in the address', () => {
    expect(stripAddress('https://user:pass@example.org/x/?a=1#b')).toBe('https://example.org/x/');
  });

  it('keeps encoded characters in the path as they are', () => {
    expect(stripAddress('https://example.org/a%20b/%23not-a-fragment/?x#y')).toBe(
      'https://example.org/a%20b/%23not-a-fragment/',
    );
  });

  it('still cuts addresses it cannot parse', () => {
    expect(stripAddress('/calc/unit-converter/?a=1#b=2')).toBe('/calc/unit-converter/');
    // The token a link from the file launcher carries to the tool it opens.
    expect(
      stripAddress('https://example.org/pdf/merge-pdf/#h=0123456789abcdef0123456789abcdef'),
    ).toBe('https://example.org/pdf/merge-pdf/');
    expect(stripAddress('/calc/unit-converter/#b=2?c')).toBe('/calc/unit-converter/');
    expect(stripAddress('not a url')).toBe('not a url');
    expect(stripAddress('')).toBe('');
  });
});

describe('redactEvent', () => {
  it('sends page views with a stripped address', () => {
    expect(
      redactEvent({
        type: 'pageview',
        url: 'https://example.org/design/color-converter/#color=%23ff0000',
      }),
    ).toEqual({ type: 'pageview', url: 'https://example.org/design/color-converter/' });
  });

  it('keeps the other fields of the event', () => {
    const event = {
      type: 'pageview',
      url: 'https://example.org/?a=1',
      payload: undefined,
      extra: 7,
    };
    expect(redactEvent(event)).toEqual({ ...event, url: 'https://example.org/' });
  });

  it('does not change the event it was given', () => {
    const event = { type: 'pageview', url: 'https://example.org/#x' };
    redactEvent(event);
    expect(event.url).toBe('https://example.org/#x');
  });

  it('drops everything that is not a page view', () => {
    expect(redactEvent({ type: 'event', url: 'https://example.org/' })).toBeNull();
    expect(redactEvent({ type: 'identify', url: 'https://example.org/' })).toBeNull();
    expect(redactEvent({ type: '', url: 'https://example.org/' })).toBeNull();
  });
});

describe('stripReferrer', () => {
  it('keeps the site and drops the page, the query string and the fragment', () => {
    expect(stripReferrer('https://mail.example.org/inbox/msg-123?token=abc#part')).toBe(
      'https://mail.example.org/',
    );
    expect(stripReferrer('https://www.example.com/search?q=private+words')).toBe(
      'https://www.example.com/',
    );
    expect(stripReferrer('http://example.org/a/b/c')).toBe('http://example.org/');
  });

  it('leaves a referrer that is already just a site unchanged', () => {
    expect(stripReferrer('https://news.example.org/')).toBe('https://news.example.org/');
    expect(stripReferrer('https://news.example.org')).toBe('https://news.example.org/');
  });

  it('keeps a port and drops credentials', () => {
    expect(stripReferrer('https://user:pass@example.org:8443/x?y=1')).toBe(
      'https://example.org:8443/',
    );
  });

  it('keeps the app a visitor came from, without anything after it', () => {
    expect(stripReferrer('android-app://com.example.reader/https/example.org/story?id=9')).toBe(
      'android-app://com.example.reader/',
    );
  });

  it('reports nothing when there is no site to name', () => {
    expect(stripReferrer('')).toBe('');
    expect(stripReferrer('not a url')).toBe('');
    expect(stripReferrer('/inbox/msg-123?token=abc')).toBe('');
    expect(stripReferrer('about:blank')).toBe('');
    expect(stripReferrer('file:///Users/someone/notes.html')).toBe('');
    expect(stripReferrer('data:text/html,<p>secret</p>')).toBe('');
  });
});

describe('narrowReferrer', () => {
  /** Like a real document: `referrer` is a read-only accessor on the prototype. */
  class FakeDocument {
    readonly #referrer: string;
    constructor(referrer: string) {
      this.#referrer = referrer;
    }
    get referrer(): string {
      return this.#referrer;
    }
  }

  it('makes the document answer with the bare site from then on, and says so', () => {
    const doc = new FakeDocument('https://mail.example.org/inbox/msg-123?token=abc');
    expect(narrowReferrer(doc)).toBe(true);
    expect(doc.referrer).toBe('https://mail.example.org/');
  });

  it('leaves an empty referrer empty', () => {
    const doc = new FakeDocument('');
    expect(narrowReferrer(doc)).toBe(true);
    expect(doc.referrer).toBe('');
  });

  it('reports failure, without throwing, for a document that keeps its full referrer', () => {
    const stubborn = Object.defineProperty({} as { referrer: string }, 'referrer', {
      configurable: false,
      get: () => 'https://mail.example.org/inbox/msg-123?token=abc',
    });
    expect(narrowReferrer(stubborn)).toBe(false);
    expect(narrowReferrer(Object.freeze({ referrer: 'https://example.org/a?b=c' }))).toBe(false);
  });

  it('reports success for a document it cannot change whose referrer is bare anyway', () => {
    expect(narrowReferrer(Object.freeze({ referrer: '' }))).toBe(true);
    expect(narrowReferrer(Object.freeze({ referrer: 'https://example.org/' }))).toBe(true);
  });

  it('can be applied twice without changing the answer', () => {
    const doc = new FakeDocument('https://example.org/a?b=c');
    narrowReferrer(doc);
    narrowReferrer(doc);
    expect(doc.referrer).toBe('https://example.org/');
  });

  it('does not touch other documents', () => {
    const narrowed = new FakeDocument('https://example.org/a?b=c');
    const other = new FakeDocument('https://example.org/a?b=c');
    narrowReferrer(narrowed);
    expect(other.referrer).toBe('https://example.org/a?b=c');
  });
});

describe('referrerIsBare', () => {
  it('accepts an empty referrer and one that names only a site', () => {
    expect(referrerIsBare({ referrer: '' })).toBe(true);
    expect(referrerIsBare({ referrer: 'https://mail.example.org/' })).toBe(true);
    expect(referrerIsBare({ referrer: 'android-app://com.example.reader/' })).toBe(true);
  });

  it('rejects anything that says more than that', () => {
    expect(referrerIsBare({ referrer: 'https://mail.example.org/inbox' })).toBe(false);
    expect(referrerIsBare({ referrer: 'https://mail.example.org/?token=abc' })).toBe(false);
    expect(referrerIsBare({ referrer: 'https://mail.example.org/#part' })).toBe(false);
    expect(referrerIsBare({ referrer: 'https://user:pass@mail.example.org/' })).toBe(false);
    expect(referrerIsBare({ referrer: 'not a url' })).toBe(false);
  });

  it('rejects a document that cannot be asked', () => {
    const broken = {
      get referrer(): string {
        throw new Error('no');
      },
    };
    expect(referrerIsBare(broken)).toBe(false);
  });

  it('agrees with narrowReferrer about every referrer it produces', () => {
    for (const referrer of [
      '',
      'https://mail.example.org/inbox/msg-123?token=abc',
      'https://EXAMPLE.org:443/Path',
      'http://[::1]:8080/x?y',
      'android-app://com.example.reader/https/example.org/story',
      'about:blank',
      'not a url',
    ]) {
      const doc = { referrer };
      expect(narrowReferrer(doc), referrer).toBe(true);
      expect(referrerIsBare(doc), referrer).toBe(true);
    }
  });
});

describe('routePattern', () => {
  it('names the dynamic segment of a tool page', () => {
    expect(routePattern('/pdf/merge-pdf/', { slug: 'merge-pdf' })).toBe('/pdf/[slug]/');
    expect(routePattern('/pdf/merge-pdf', { slug: 'merge-pdf' })).toBe('/pdf/[slug]');
  });

  it('returns static routes unchanged', () => {
    expect(routePattern('/', {})).toBe('/');
    expect(routePattern('/privacy/', {})).toBe('/privacy/');
    expect(routePattern('/pdf/', null)).toBe('/pdf/');
  });

  it('replaces the last matching segment, not an earlier one with the same text', () => {
    expect(routePattern('/text/text/', { slug: 'text' })).toBe('/text/[slug]/');
  });

  it('ignores parameters that are not in the path', () => {
    expect(routePattern('/pdf/merge-pdf/', { slug: 'split-pdf' })).toBe('/pdf/merge-pdf/');
    expect(routePattern('/pdf/merge-pdf/', { slug: ['a', 'b'], other: undefined })).toBe(
      '/pdf/merge-pdf/',
    );
  });
});

describe('analyticsFlag', () => {
  it('is on for production deployments on Vercel', () => {
    expect(analyticsFlag({ VERCEL: '1', VERCEL_ENV: 'production' })).toBe('true');
  });

  it('is off everywhere else', () => {
    expect(analyticsFlag({})).toBe('false');
    expect(analyticsFlag({ VERCEL: '1', VERCEL_ENV: 'preview' })).toBe('false');
    expect(analyticsFlag({ VERCEL: '1', VERCEL_ENV: 'development' })).toBe('false');
    // VERCEL_ENV alone can be set by `vercel env pull`; that is not a Vercel build.
    expect(analyticsFlag({ VERCEL_ENV: 'production' })).toBe('false');
    expect(analyticsFlag({ CI: 'true', NODE_ENV: 'production' })).toBe('false');
  });

  it('can be forced either way', () => {
    expect(analyticsFlag({ NEXT_PUBLIC_ANALYTICS: 'true' })).toBe('true');
    expect(
      analyticsFlag({ VERCEL: '1', VERCEL_ENV: 'production', NEXT_PUBLIC_ANALYTICS: 'false' }),
    ).toBe('false');
    // Anything but the two literal values is ignored.
    expect(analyticsFlag({ NEXT_PUBLIC_ANALYTICS: '1' })).toBe('false');
  });
});
