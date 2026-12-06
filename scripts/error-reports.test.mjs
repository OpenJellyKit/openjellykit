import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundleReporter, checkRewrite } from './build-reporter.mjs';
import {
  envelopeUrl,
  errorReportsFlag,
  parseDsn,
  releaseOf,
  REPORTS_TUNNEL,
  sourceMapUpload,
} from './lib/error-reports.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DSN = 'https://0123456789abcdef0123456789abcdef@o1.ingest.us.sentry.io/42';
const PRODUCTION = { VERCEL: '1', VERCEL_ENV: 'production', NEXT_PUBLIC_SENTRY_DSN: DSN };

describe('parseDsn and envelopeUrl', () => {
  it('read a DSN and name its envelope endpoint, key in the query string', () => {
    expect(parseDsn(DSN)).toEqual({
      publicKey: '0123456789abcdef0123456789abcdef',
      host: 'o1.ingest.us.sentry.io',
      projectId: '42',
    });
    expect(envelopeUrl(` ${DSN} `)).toBe(
      'https://o1.ingest.us.sentry.io/api/42/envelope/?sentry_key=0123456789abcdef0123456789abcdef&sentry_version=7',
    );
  });

  it('refuse anything that is not a plain public DSN', () => {
    for (const bad of [
      undefined,
      '',
      'not a url',
      DSN.replace('https:', 'http:'),
      DSN.replace('0123456789abcdef0123456789abcdef', 'short'),
      DSN.replace('@', ':secret@'),
      `${DSN}?x=1`,
      `${DSN}#x`,
      DSN.replace('/42', '/abc'),
      DSN.replace('/42', '/'),
    ]) {
      expect(parseDsn(bad), String(bad)).toBeNull();
      expect(envelopeUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe('errorReportsFlag', () => {
  it('is on only for production builds on Vercel that have a DSN', () => {
    expect(errorReportsFlag(PRODUCTION)).toBe('true');
    expect(errorReportsFlag({ ...PRODUCTION, NEXT_PUBLIC_SENTRY_DSN: undefined })).toBe('false');
    expect(errorReportsFlag({ ...PRODUCTION, VERCEL_ENV: 'preview' })).toBe('false');
    expect(errorReportsFlag({ ...PRODUCTION, VERCEL_ENV: 'development' })).toBe('false');
    expect(errorReportsFlag({ VERCEL_ENV: 'production', NEXT_PUBLIC_SENTRY_DSN: DSN })).toBe(
      'false',
    );
    expect(errorReportsFlag({ NEXT_PUBLIC_SENTRY_DSN: DSN })).toBe('false');
    expect(errorReportsFlag({})).toBe('false');
  });

  it('can be forced either way, but never on without a valid DSN', () => {
    expect(
      errorReportsFlag({ NEXT_PUBLIC_ERROR_REPORTS: 'true', NEXT_PUBLIC_SENTRY_DSN: DSN }),
    ).toBe('true');
    expect(errorReportsFlag({ ...PRODUCTION, NEXT_PUBLIC_ERROR_REPORTS: 'false' })).toBe('false');
    expect(errorReportsFlag({ NEXT_PUBLIC_ERROR_REPORTS: 'true' })).toBe('false');
    expect(
      errorReportsFlag({ NEXT_PUBLIC_ERROR_REPORTS: 'true', NEXT_PUBLIC_SENTRY_DSN: 'nonsense' }),
    ).toBe('false');
    expect(errorReportsFlag({ ...PRODUCTION, NEXT_PUBLIC_ERROR_REPORTS: '1' })).toBe('true');
  });
});

describe('releaseOf', () => {
  it("is Vercel's commit, else git's, else nothing", () => {
    expect(releaseOf({ VERCEL_GIT_COMMIT_SHA: 'abcdef1234567' })).toBe('abcdef1234567');
    expect(releaseOf({}, ROOT)).toMatch(/^[0-9a-f]{40}$/);
    expect(releaseOf({ VERCEL_GIT_COMMIT_SHA: 'not a sha' }, ROOT)).toMatch(/^[0-9a-f]{40}$/);
    expect(releaseOf({}, '/')).toBeNull();
  });
});

describe('sourceMapUpload', () => {
  const upload = { SENTRY_AUTH_TOKEN: 'token', SENTRY_ORG: 'org', SENTRY_PROJECT: 'project' };

  it('needs reporting on and all three variables', () => {
    expect(sourceMapUpload({ ...PRODUCTION, ...upload })).toEqual({
      token: 'token',
      org: 'org',
      project: 'project',
      url: 'https://us.sentry.io',
    });
    expect(sourceMapUpload(upload)).toBeNull();
    expect(sourceMapUpload({ ...PRODUCTION, ...upload, VERCEL_ENV: 'preview' })).toBeNull();
    for (const missing of Object.keys(upload)) {
      expect(sourceMapUpload({ ...PRODUCTION, ...upload, [missing]: ' ' }), missing).toBeNull();
    }
  });

  it("addresses the DSN's region unless told otherwise", () => {
    const eu = DSN.replace('.us.', '.de.');
    expect(sourceMapUpload({ ...PRODUCTION, ...upload, NEXT_PUBLIC_SENTRY_DSN: eu }).url).toBe(
      'https://de.sentry.io',
    );
    const plain = DSN.replace('o1.ingest.us.sentry.io', 'o1.ingest.sentry.io');
    expect(sourceMapUpload({ ...PRODUCTION, ...upload, NEXT_PUBLIC_SENTRY_DSN: plain }).url).toBe(
      'https://sentry.io',
    );
    expect(
      sourceMapUpload({ ...PRODUCTION, ...upload, SENTRY_URL: 'https://sentry.example/' }).url,
    ).toBe('https://sentry.example');
  });
});

describe('the rewrite check and vercel.json', () => {
  const vercel = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const rule = { source: REPORTS_TUNNEL, destination: envelopeUrl(DSN) };

  it('validates any /_reports/errors/ rewrite configured in vercel.json', () => {
    const rewrites = vercel.rewrites ?? [];
    const reports = rewrites.filter((entry) => entry.source === REPORTS_TUNNEL);
    expect(reports.length).toBeLessThanOrEqual(1);
    if (reports.length === 1) {
      expect(reports[0].destination).toMatch(
        /^https:\/\/o\d+\.ingest\.([a-z]{2}\.)?sentry\.io\/api\/\d+\/envelope\/\?sentry_key=[0-9a-f]{32}&sentry_version=7$/,
      );
      if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
        expect(checkRewrite(vercel, process.env.NEXT_PUBLIC_SENTRY_DSN)).toBeNull();
      }
    }
  });

  it('validates that a configured rewrite matches NEXT_PUBLIC_SENTRY_DSN on Vercel', () => {
    const configured = { rewrites: [rule] };
    const otherDsn = DSN.replace(/\/42$/, '/43');
    expect(checkRewrite(configured, DSN)).toBeNull();
    expect(checkRewrite(configured, otherDsn)).toMatch(/but NEXT_PUBLIC_SENTRY_DSN names/);
    expect(checkRewrite({ rewrites: [] }, DSN)).toMatch(/no rewrite/);
  });

  it('leaves the content security policy at connect-src self', () => {
    const csp = vercel.headers[0].headers.find(
      (header) => header.key === 'Content-Security-Policy',
    );
    expect(csp.value).toContain("connect-src 'self' blob: data:;");
    expect(csp.value).not.toMatch(/sentry/i);
  });
});

describe('the reporting chunk', () => {
  it('is one ES module that exports start, with its settings written in', async () => {
    const code = await bundleReporter({ dsn: DSN, release: 'abc1234', tunnel: REPORTS_TUNNEL });
    expect(code).toMatch(/export\s*\{\s*\w+ as start\s*\}/);
    expect(code).toContain(REPORTS_TUNNEL);
    expect(code).toContain('abc1234');
    expect(code).not.toMatch(/^import |\bimport\s*\(/m);
    // Nothing that watches what a person does, stores anything, or reaches
    // anywhere but the report address.
    for (const absent of [
      'ui.click',
      'ui.input',
      'XMLHttpRequest',
      'sendBeacon',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'document.cookie',
      'history.pushState',
      '__SENTRY_DEBUG__',
    ]) {
      expect(code, absent).not.toContain(absent);
    }
  }, 60_000);
});
