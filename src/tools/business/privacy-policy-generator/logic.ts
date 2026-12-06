import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type PolicyBlock = { kind: 'p'; text: string } | { kind: 'list'; items: string[] };
export type PolicySection = { heading: string; blocks: PolicyBlock[] };
export type Policy = { title: string; effective: string; sections: PolicySection[] };
export type PolicyResult = { policy: Policy; warnings: string[] };

/** A date as it is written in the policy: 5 December 2026. */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function isEmail(value: string): boolean {
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/u.test(value);
}

/** Lines of the named-providers box, trimmed, blank ones dropped, at most 50. */
export function providerLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/u)
    .map((line) => line.trim().replace(/^[-*•]\s*/u, ''))
    .filter((line) => line.length > 0)
    .slice(0, 50);
}

const p = (text: string): PolicyBlock => ({ kind: 'p', text });
const list = (items: string[]): PolicyBlock => ({ kind: 'list', items });

export function buildPolicy(options: Options, today: Date): PolicyResult {
  const warnings: string[] = [];
  const name = options.orgName.trim();
  if (name === '') warnings.push(s.needName);
  const org = name || s.yourBusiness;
  const site = options.website.trim() || s.siteFallback;
  const email = options.contactEmail.trim();
  if (email !== '' && !isEmail(email)) warnings.push(s.badEmail(email));
  const address = options.address.trim();
  const gdpr = options.law === 'gdpr' || options.law === 'both';
  const ccpa = options.law === 'ccpa' || options.law === 'both';
  const sections: PolicySection[] = [];

  const intro = [p(s.intro(org, site))];
  if (gdpr) intro.push(p(s.introController(org)));
  sections.push({ heading: s.hIntro, blocks: intro });

  const collected: string[] = [];
  if (options.collectContact) collected.push(s.itemContact);
  if (options.collectAccount) collected.push(s.itemAccount);
  if (options.collectPayment) collected.push(s.itemPayment);
  if (options.collectUsage) collected.push(s.itemUsage);
  if (options.collectLocation) collected.push(s.itemLocation);
  if (options.collectMarketing) collected.push(s.itemMarketing);
  sections.push({
    heading: s.hCollect,
    blocks: collected.length > 0 ? [p(s.collectLead), list(collected)] : [p(s.collectNone)],
  });

  const uses = [s.useProvide];
  if (options.collectContact) uses.push(s.useRespond);
  if (options.collectAccount) uses.push(s.useAccount);
  if (options.collectPayment) uses.push(s.usePayment);
  if (options.collectUsage) uses.push(s.useImprove);
  if (options.collectLocation) uses.push(s.useLocation);
  if (options.collectMarketing) uses.push(s.useMarketing);
  uses.push(s.useLegal);
  sections.push({ heading: s.hUse, blocks: [p(s.useLead), list(uses)] });

  if (gdpr) {
    const bases = [s.baseContract, s.baseLegitimate];
    const needsConsent =
      options.collectMarketing ||
      options.collectLocation ||
      options.cookies === 'analytics' ||
      options.cookies === 'advertising';
    if (needsConsent) bases.push(s.baseConsent);
    bases.push(s.baseLegal);
    sections.push({ heading: s.hBases, blocks: [p(s.basesLead), list(bases)] });
  }

  const cookieBlocks: PolicyBlock[] = [];
  switch (options.cookies) {
    case 'none':
      cookieBlocks.push(p(s.cookiesNoneText));
      break;
    case 'essential':
      cookieBlocks.push(p(s.cookiesEssentialText));
      break;
    case 'analytics':
      cookieBlocks.push(p(s.cookiesAnalyticsText), p(s.cookiesConsent), p(s.cookiesBrowser));
      break;
    case 'advertising':
      cookieBlocks.push(p(s.cookiesAdvertisingText), p(s.cookiesConsent), p(s.cookiesBrowser));
      break;
  }
  sections.push({ heading: s.hCookies, blocks: cookieBlocks });

  const kinds: string[] = [];
  if (options.processorHosting) kinds.push(s.procHosting);
  if (options.processorAnalytics) kinds.push(s.procAnalytics);
  if (options.processorPayments) kinds.push(s.procPayments);
  if (options.processorEmail) kinds.push(s.procEmail);
  const named = providerLines(options.namedProcessors);
  const processorBlocks: PolicyBlock[] = [];
  if (kinds.length > 0 || named.length > 0) {
    processorBlocks.push(p(s.processorsLead));
    if (kinds.length > 0) processorBlocks.push(list(kinds));
    if (named.length > 0) processorBlocks.push(p(s.processorsNamed), list(named));
  } else {
    processorBlocks.push(p(s.processorsNone));
  }
  sections.push({ heading: s.hProcessors, blocks: processorBlocks });

  sections.push({
    heading: s.hSharing,
    blocks: [p(options.sellsData ? s.sharingSell : s.sharingNoSell), p(s.sharingLegal)],
  });

  if (options.internationalTransfers)
    sections.push({ heading: s.hTransfers, blocks: [p(s.transfers)] });

  const months = Math.round(options.retentionMonths);
  sections.push({
    heading: s.hRetention,
    blocks: [p(months > 0 ? s.retentionFixed(months) : s.retentionNeeded)],
  });

  const rights: PolicyBlock[] = [p(s.rightsGeneral)];
  if (gdpr) rights.push(p(s.rightsGdpr));
  if (ccpa) rights.push(p(s.rightsCcpa));
  rights.push(p(email && isEmail(email) ? s.rightsHow(email) : s.rightsHowNoEmail));
  sections.push({ heading: s.hRights, blocks: rights });

  sections.push({ heading: s.hChildren, blocks: [p(s.children(Math.round(options.childrenAge)))] });
  sections.push({ heading: s.hSecurity, blocks: [p(s.security)] });
  sections.push({ heading: s.hChanges, blocks: [p(s.changes)] });

  const contact: string[] = [];
  if (email) contact.push(s.contactEmailLine(email));
  if (address) contact.push(s.contactAddressLine(address));
  if (options.website.trim()) contact.push(s.contactWebsiteLine(options.website.trim()));
  sections.push({
    heading: s.hContact,
    blocks: contact.length > 0 ? [p(s.contactLead(org)), list(contact)] : [p(s.contactLead(org))],
  });

  const date = options.effectiveDate.trim() || formatDate(today);
  return { policy: { title: s.docTitle, effective: s.effective(date), sections }, warnings };
}

/** Escapes characters Markdown would read as formatting. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>#|~]/gu, (char) => `\\${char}`);
}

export function toMarkdown(policy: Policy): string {
  const out = [
    code`# ${escapeMarkdown(policy.title)}`,
    code`_${escapeMarkdown(policy.effective)}_`,
  ];
  policy.sections.forEach((section, index) => {
    out.push(code`## ${index + 1}. ${escapeMarkdown(section.heading)}`);
    for (const block of section.blocks) {
      if (block.kind === 'p') out.push(escapeMarkdown(block.text));
      else out.push(block.items.map((item) => code`- ${escapeMarkdown(item)}`).join('\n'));
    }
  });
  return `${out.join('\n\n')}\n`;
}

export function toPlainText(policy: Policy): string {
  const out = [policy.title.toUpperCase(), policy.effective];
  policy.sections.forEach((section, index) => {
    out.push(code`${index + 1}. ${section.heading}`);
    for (const block of section.blocks) {
      if (block.kind === 'p') out.push(block.text);
      else out.push(block.items.map((item) => code`- ${item}`).join('\n'));
    }
  });
  return `${out.join('\n\n')}\n`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A complete, unstyled HTML page holding the policy, every value escaped. */
export function toHtmlDocument(policy: Policy): string {
  const body: string[] = [
    code`<h1>${escapeHtml(policy.title)}</h1>`,
    code`<p><em>${escapeHtml(policy.effective)}</em></p>`,
  ];
  policy.sections.forEach((section, index) => {
    body.push(code`<h2>${index + 1}. ${escapeHtml(section.heading)}</h2>`);
    for (const block of section.blocks) {
      if (block.kind === 'p') body.push(code`<p>${escapeHtml(block.text)}</p>`);
      else
        body.push(
          code`<ul>${block.items.map((item) => code`<li>${escapeHtml(item)}</li>`).join('')}</ul>`,
        );
    }
  });
  return [
    code`<!doctype html>`,
    code`<html lang="en">`,
    code`<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(policy.title)}</title></head>`,
    code`<body>`,
    ...body,
    code`</body>`,
    code`</html>`,
    '',
  ].join('\n');
}
