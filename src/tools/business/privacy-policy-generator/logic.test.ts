import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildPolicy,
  escapeMarkdown,
  formatDate,
  providerLines,
  toHtmlDocument,
  toMarkdown,
  toPlainText,
  type Policy,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const today = new Date(2026, 11, 5);

function headings(policy: Policy): string[] {
  return policy.sections.map((section) => section.heading);
}

function allText(policy: Policy): string {
  return JSON.stringify(policy);
}

describe('formatDate', () => {
  it('writes day, month name and year', () => {
    expect(formatDate(new Date(2026, 0, 1))).toBe('1 January 2026');
    expect(formatDate(new Date(2024, 1, 29))).toBe('29 February 2024');
  });
});

describe('providerLines', () => {
  it('trims, drops blanks and list markers, and caps the count', () => {
    expect(providerLines(' - A: hosting\n\n• B: email \r\n* C')).toEqual([
      'A: hosting',
      'B: email',
      'C',
    ]);
    expect(providerLines('x\n'.repeat(80))).toHaveLength(50);
    expect(providerLines('')).toEqual([]);
  });
});

describe('buildPolicy', () => {
  it('builds the default GDPR policy with every core section', () => {
    const { policy, warnings } = buildPolicy(defaults, today);
    expect(warnings).toEqual([]);
    expect(policy.effective).toBe(s.effective('5 December 2026'));
    expect(headings(policy)).toEqual([
      s.hIntro,
      s.hCollect,
      s.hUse,
      s.hBases,
      s.hCookies,
      s.hProcessors,
      s.hSharing,
      s.hTransfers,
      s.hRetention,
      s.hRights,
      s.hChildren,
      s.hSecurity,
      s.hChanges,
      s.hContact,
    ]);
    const text = allText(policy);
    expect(text).toContain(s.intro('Harbourline Studio', 'harbourline.example'));
    expect(text).toContain(s.rightsGdpr);
    expect(text).not.toContain(s.rightsCcpa);
    expect(text).toContain(s.retentionFixed(24));
    expect(text).toContain(s.children(16));
  });

  it('includes only what was ticked', () => {
    const { policy } = buildPolicy(
      { ...defaults, collectPayment: true, collectMarketing: false, collectUsage: false },
      today,
    );
    const text = allText(policy);
    expect(text).toContain(s.itemPayment);
    expect(text).toContain(s.usePayment);
    expect(text).not.toContain(s.itemMarketing);
    expect(text).not.toContain(s.itemUsage);
  });

  it('says so when nothing is collected and no providers are used', () => {
    const { policy } = buildPolicy(
      {
        ...defaults,
        collectContact: false,
        collectUsage: false,
        collectMarketing: false,
        processorHosting: false,
        processorAnalytics: false,
        processorEmail: false,
        cookies: 'none',
      },
      today,
    );
    const text = allText(policy);
    expect(text).toContain(s.collectNone);
    expect(text).toContain(s.processorsNone);
    expect(text).toContain(s.cookiesNoneText);
    // Without marketing, location or tracking cookies there is no consent basis.
    expect(text).not.toContain(s.baseConsent);
  });

  it('adds California rights and the selling notice', () => {
    const { policy } = buildPolicy({ ...defaults, law: 'ccpa', sellsData: true }, today);
    expect(headings(policy)).not.toContain(s.hBases);
    const text = allText(policy);
    expect(text).toContain(s.rightsCcpa);
    expect(text).toContain(s.sharingSell);
    expect(text).not.toContain(s.rightsGdpr);
  });

  it('covers both laws together', () => {
    const text = allText(buildPolicy({ ...defaults, law: 'both' }, today).policy);
    expect(text).toContain(s.rightsCcpa);
    expect(text).toContain(s.rightsGdpr);
  });

  it('uses an indefinite retention when the period is 0', () => {
    const text = allText(buildPolicy({ ...defaults, retentionMonths: 0 }, today).policy);
    expect(text).toContain(s.retentionNeeded);
    expect(allText(buildPolicy({ ...defaults, retentionMonths: 1 }, today).policy)).toContain(
      s.retentionFixed(1),
    );
  });

  it('drops international transfers when untouched', () => {
    expect(
      headings(buildPolicy({ ...defaults, internationalTransfers: false }, today).policy),
    ).not.toContain(s.hTransfers);
  });

  it('lists named providers', () => {
    const text = allText(
      buildPolicy({ ...defaults, namedProcessors: 'Northwind: hosting\nTailspin: email' }, today)
        .policy,
    );
    expect(text).toContain('Northwind: hosting');
    expect(text).toContain(s.processorsNamed);
  });

  it('keeps a typed effective date', () => {
    expect(
      buildPolicy({ ...defaults, effectiveDate: '1 March 2027' }, today).policy.effective,
    ).toBe(s.effective('1 March 2027'));
  });

  it('warns about a missing name and a bad email', () => {
    const { policy, warnings } = buildPolicy(
      { ...defaults, orgName: ' ', contactEmail: 'privacy' },
      today,
    );
    expect(warnings).toEqual([s.needName, s.badEmail('privacy')]);
    expect(allText(policy)).toContain(s.rightsHowNoEmail);
  });

  it('keeps Unicode names', () => {
    const text = toPlainText(buildPolicy({ ...defaults, orgName: 'Café Zoë 東京' }, today).policy);
    expect(text).toContain('Café Zoë 東京');
  });
});

describe('writers', () => {
  const { policy } = buildPolicy(
    { ...defaults, orgName: '<b>Acme_*Corp*</b> & Co', namedProcessors: '<script>x</script>' },
    today,
  );

  it('escapes Markdown formatting in values', () => {
    expect(escapeMarkdown('a*b_c[d]')).toBe('a\\*b\\_c\\[d\\]');
    const markdown = toMarkdown(policy);
    expect(
      markdown.startsWith('# Privacy Policy\n\n_Effective date: 5 December 2026_\n\n## 1. '),
    ).toBe(true);
    expect(markdown).toContain('\\<b\\>Acme\\_\\*Corp\\*\\</b\\> & Co');
    expect(markdown).not.toContain('<script>');
  });

  it('escapes HTML in the page export', () => {
    const html = toHtmlDocument(policy);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('&lt;b&gt;Acme_*Corp*&lt;/b&gt; &amp; Co');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('numbers sections in plain text', () => {
    const text = toPlainText(policy);
    expect(
      text.startsWith('PRIVACY POLICY\n\nEffective date: 5 December 2026\n\n1. Who we are'),
    ).toBe(true);
    expect(text).toContain(`14. ${s.hContact}`);
  });
});
