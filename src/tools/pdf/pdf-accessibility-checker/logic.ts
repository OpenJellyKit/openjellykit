import {
  formatPageList,
  inspectAccessibility,
  type AccessibilityFacts,
  type AccessibilityInspection,
  type ContentFacts,
  type DocumentFacts,
  type EncryptionFacts,
  type HeadingFact,
  type ResourceFacts,
  type UnresolvedFacts,
} from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Status = 'pass' | 'fail' | 'unknown';
/** How much a failure matters: `critical` and `serious` are "must fix". */
export type Severity = 'critical' | 'serious' | 'moderate' | 'minor';

export type CheckId =
  | 'tagged'
  | 'roles'
  | 'language'
  | 'title'
  | 'displayTitle'
  | 'figures'
  | 'images'
  | 'text'
  | 'linked'
  | 'tabs'
  | 'headings'
  | 'tables'
  | 'fonts'
  | 'bookmarks'
  | 'pdfua'
  | 'encryption';

export type Finding = {
  id: CheckId;
  title: string;
  status: Status;
  severity: Severity;
  /** What was read. */
  lookedAt: string;
  /** What was found, in one or two sentences. */
  found: string;
  /** Why it matters to someone using a screen reader. */
  why: string;
  /** What to do about it; for a pass, nothing. */
  fix: string;
};

/** Documents of this many pages or more are expected to have bookmarks. */
export const BOOKMARK_PAGES = 10;
/** Documents shorter than this may reasonably have no headings. */
export const HEADING_PAGES = 3;
/** Page lists are shortened past this many pages. */
const PAGE_LIST_MAX = 20;
/** Names listed before "and N more". */
const NAME_LIST_MAX = 8;

export async function checkPdf(
  bytes: Uint8Array,
  fileName: string,
  signal?: AbortSignal,
): Promise<Readout> {
  return buildReadout(await inspectAccessibility(bytes, { signal }), fileName);
}

/** "page 3", "pages 1–4, 7", or the first pages and how many more. */
export function pagesLabel(pages: readonly number[]): string {
  if (pages.length === 1) return s.pageList(String(pages[0]));
  if (pages.length <= PAGE_LIST_MAX) return s.pagesList(formatPageList(pages));
  return s.pagesListMore(
    formatPageList(pages.slice(0, PAGE_LIST_MAX)),
    pages.length - PAGE_LIST_MAX,
  );
}

function namesLabel(names: readonly string[]): string {
  const shown = names.slice(0, NAME_LIST_MAX).join(s.listJoin);
  return names.length > NAME_LIST_MAX ? s.andMore(shown, names.length - NAME_LIST_MAX) : shown;
}

export type LanguageVerdict =
  | { kind: 'ok'; tag: string; name: string }
  | { kind: 'malformed' | 'undetermined' | 'unrecognised'; tag: string };

const UNDETERMINED = new Set(['und', 'mul', 'zxx', 'mis']);

/**
 * Whether a /Lang value is a well-formed BCP 47 tag (by the platform's own
 * parser) whose primary language the platform recognises.
 */
export function judgeLanguage(tag: string): LanguageVerdict {
  let canonical: string;
  try {
    const [first] = Intl.getCanonicalLocales(tag);
    if (!first) return { kind: 'malformed', tag };
    canonical = first;
  } catch {
    return { kind: 'malformed', tag };
  }
  const primary = canonical.split('-')[0]?.toLowerCase() ?? '';
  if (UNDETERMINED.has(primary)) return { kind: 'undetermined', tag };
  let name: string | undefined;
  try {
    const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
    if (names.of(primary) !== undefined) name = names.of(canonical) ?? names.of(primary);
  } catch {
    name = undefined;
  }
  return name ? { kind: 'ok', tag, name } : { kind: 'unrecognised', tag };
}

/** The first problem in a heading sequence, or null when it reads cleanly. */
export function headingProblem(headings: readonly HeadingFact[]): string | null {
  const numbered = headings.filter((heading) => heading.level !== null);
  if (numbered.length > 0 && numbered.length < headings.length) return s.headingsMixed;
  const first = numbered[0];
  if (first && first.level !== 1) return s.headingsFirst(first.level as number);
  for (let i = 1; i < numbered.length; i += 1) {
    const before = (numbered[i - 1] as HeadingFact).level as number;
    const heading = numbered[i] as HeadingFact;
    const level = heading.level as number;
    if (level > before + 1) {
      return heading.page === null
        ? s.headingsSkip(before, level)
        : s.headingsSkipOn(before, level, pagesLabel([heading.page]));
    }
  }
  return null;
}

const META: Record<
  CheckId,
  { title: string; severity: Severity; lookedAt: string; why: string; fix: string }
> = {
  tagged: {
    title: s.taggedTitle,
    severity: 'critical',
    lookedAt: s.taggedLooked,
    why: s.taggedWhy,
    fix: s.taggedFix,
  },
  roles: {
    title: s.rolesTitle,
    severity: 'moderate',
    lookedAt: s.rolesLooked,
    why: s.rolesWhy,
    fix: s.rolesFix,
  },
  language: {
    title: s.languageTitle,

    severity: 'serious',
    lookedAt: s.languageLooked,
    why: s.languageWhy,
    fix: s.languageFix,
  },
  title: {
    title: s.titleTitle,
    // eslint-disable-next-line toolbox/no-hardcoded-strings -- a severity id, not text anyone reads.
    severity: 'serious',
    lookedAt: s.titleLooked,
    why: s.titleWhy,
    fix: s.titleFix,
  },
  displayTitle: {
    title: s.displayTitleTitle,
    severity: 'moderate',
    lookedAt: s.displayTitleLooked,
    why: s.displayTitleWhy,
    fix: s.displayTitleFix,
  },
  figures: {
    title: s.figuresTitle,
    severity: 'critical',
    lookedAt: s.figuresLooked,
    why: s.figuresWhy,
    fix: s.figuresFix,
  },
  images: {
    title: s.imagesTitle,

    severity: 'serious',
    lookedAt: s.imagesLooked,
    why: s.imagesWhy,
    fix: s.imagesFix,
  },
  text: {
    title: s.textTitle,
    // eslint-disable-next-line toolbox/no-hardcoded-strings -- a severity id, not text anyone reads.
    severity: 'serious',
    lookedAt: s.textLooked,
    why: s.textWhy,
    fix: s.textFix,
  },
  linked: {
    title: s.linkedTitle,

    severity: 'serious',
    lookedAt: s.linkedLooked,
    why: s.linkedWhy,
    fix: s.linkedFix,
  },
  tabs: {
    title: s.tabsTitle,
    severity: 'moderate',
    lookedAt: s.tabsLooked,
    why: s.tabsWhy,
    fix: s.tabsFix,
  },
  headings: {
    title: s.headingsTitle,
    severity: 'moderate',
    lookedAt: s.headingsLooked,
    why: s.headingsWhy,
    fix: s.headingsFix,
  },
  tables: {
    title: s.tablesTitle,

    severity: 'serious',
    lookedAt: s.tablesLooked,
    why: s.tablesWhy,
    fix: s.tablesFix,
  },
  fonts: {
    title: s.fontsTitle,
    severity: 'moderate',
    lookedAt: s.fontsLooked,
    why: s.fontsWhy,
    fix: s.fontsFix,
  },
  bookmarks: {
    title: s.bookmarksTitle,
    severity: 'minor',
    lookedAt: s.bookmarksLooked(BOOKMARK_PAGES),
    why: s.bookmarksWhy,
    fix: s.bookmarksFix,
  },
  pdfua: {
    title: s.pdfuaTitle,
    severity: 'minor',
    lookedAt: s.pdfuaLooked,
    why: s.pdfuaWhy,
    fix: s.pdfuaFix,
  },
  encryption: {
    title: s.encryptionTitle,
    severity: 'critical',
    lookedAt: s.encryptionLooked,
    why: s.encryptionWhy,
    fix: s.encryptionFix,
  },
};

const make = (id: CheckId, status: Status, found: string): Finding => ({
  id,
  status,
  found,
  ...META[id],
});

export function checkEncryption(encryption: EncryptionFacts | null): Finding {
  if (!encryption) return make('encryption', 'pass', s.encryptionNone);
  const permissions = encryption.permissions;
  if (!permissions) return make('encryption', 'unknown', s.encryptionUnknown);
  if (permissions.accessibility === false) {
    return make('encryption', 'fail', s.encryptionBlocked);
  }
  if (permissions.accessibility === null && !permissions.copy) {
    return make('encryption', 'fail', s.encryptionBlockedOld);
  }
  return make('encryption', 'pass', s.encryptionAllowed);
}

/**
 * The structure is usable: marked, with a tree that has elements. A tree whose
 * walk stopped at its cap before reaching an element may still have them.
 */
function isTagged(document: DocumentFacts, facts: AccessibilityFacts): boolean {
  const structure = facts.structure;
  return document.tagged && structure !== null && (structure.elements > 0 || structure.truncated);
}

function checkTagging(document: DocumentFacts, facts: AccessibilityFacts): Finding {
  const structure = facts.structure;
  if (!document.tagged && !structure) return make('tagged', 'fail', s.taggedNone);
  if (!structure) return make('tagged', 'fail', s.taggedNoTree);
  if (!document.tagged) return make('tagged', 'fail', s.taggedNotMarked);
  if (structure.elements === 0) {
    return structure.truncated
      ? make('tagged', 'unknown', s.structureStopped)
      : make('tagged', 'fail', s.taggedEmpty);
  }
  if (document.suspectTags) return make('tagged', 'fail', s.taggedSuspect);
  return make('tagged', 'pass', s.taggedPass(structure.elements));
}

function checkRoles(facts: AccessibilityFacts): Finding {
  const structure = facts.structure;
  if (!structure || (structure.elements === 0 && !structure.truncated)) {
    return make('roles', 'unknown', s.rolesNoTree);
  }
  if (structure.unmappedTypes.length > 0) {
    return make('roles', 'fail', s.rolesFail(namesLabel(structure.unmappedTypes)));
  }
  return make('roles', 'pass', s.rolesPass(structure.types.length));
}

function checkLanguage(
  document: DocumentFacts,
  facts: AccessibilityFacts,
  encrypted: boolean,
): Finding {
  if (!facts.languageDeclared) return make('language', 'fail', s.languageMissing);
  if (document.language === null) {
    return encrypted
      ? make('language', 'unknown', s.languageUnreadable)
      : make('language', 'fail', s.languageEmpty);
  }
  const verdict = judgeLanguage(document.language);
  switch (verdict.kind) {
    case 'ok':
      return make('language', 'pass', s.languagePass(verdict.tag, verdict.name));
    case 'malformed':
      return make('language', 'fail', s.languageMalformed(verdict.tag));
    case 'undetermined':
      return make('language', 'fail', s.languageUndetermined(verdict.tag));
    case 'unrecognised':
      return make('language', 'unknown', s.languageUnrecognised(verdict.tag));
  }
}

function checkTitle(
  document: DocumentFacts,
  facts: AccessibilityFacts,
  encrypted: boolean,
): Finding {
  const title = document.title ?? facts.xmpTitle;
  if (title) return make('title', 'pass', s.titlePass(title));
  if (facts.titleDeclared && encrypted) return make('title', 'unknown', s.titleUnreadable);
  if (document.hasXmp && encrypted) return make('title', 'unknown', s.titleXmpUnreadable);
  return make('title', 'fail', s.titleMissing);
}

function checkDisplayTitle(facts: AccessibilityFacts): Finding {
  if (facts.displayDocTitle === true) return make('displayTitle', 'pass', s.displayTitlePass);
  if (facts.displayDocTitle === false) return make('displayTitle', 'fail', s.displayTitleFalse);
  return make('displayTitle', 'fail', s.displayTitleMissing);
}

function drawnImages(facts: AccessibilityFacts, resources: ResourceFacts | null): number | null {
  if (facts.content) {
    // Artifacts are decoration by declaration: they need no alternative text.
    const { tagged, outside } = facts.content.images;
    return tagged + outside;
  }
  return resources ? resources.images.filter((image) => !image.stencilMask).length : null;
}

/** Why some content was not read, or null when every page was. */
function contentPartial(content: ContentFacts): string | null {
  if (content.truncated) return s.contentStopped;
  if (content.pagesUnreadable.length > 0) {
    return s.contentUnreadable(pagesLabel(content.pagesUnreadable));
  }
  return null;
}

function checkFigures(
  document: DocumentFacts,
  facts: AccessibilityFacts,
  resources: ResourceFacts | null,
): Finding {
  if (!isTagged(document, facts)) {
    const images = drawnImages(facts, resources);
    if (images === null) return make('figures', 'unknown', s.encryptedHidden);
    // Without the content (encrypted), inline images are not seen at all.
    const partial = facts.content
      ? contentPartial(facts.content)
      : resources?.truncated
        ? s.imagesStopped
        : s.encryptedHidden;
    if (images === 0 && partial) return make('figures', 'unknown', partial);
    return images > 0
      ? make('figures', 'fail', s.figuresUntagged(images))
      : make('figures', 'pass', s.figuresUntaggedNoImages);
  }
  const figures = (facts.structure as NonNullable<AccessibilityFacts['structure']>).figures;
  if (figures.without > 0) {
    return make(
      'figures',
      'fail',
      figures.pagesWithout.length > 0
        ? s.figuresMissingOn(figures.without, figures.total, pagesLabel(figures.pagesWithout))
        : s.figuresMissing(figures.without, figures.total),
    );
  }
  if (figures.unreadable > 0)
    return make('figures', 'unknown', s.figuresUnreadable(figures.unreadable));
  if (figures.total === 0) return make('figures', 'pass', s.figuresNone);
  return make('figures', 'pass', s.figuresPass(figures.total));
}

function checkImages(facts: AccessibilityFacts): Finding {
  const content = facts.content;
  if (!content) return make('images', 'unknown', s.encryptedHidden);
  const { tagged, artifact, outside } = content.images;
  if (outside > 0) {
    return make(
      'images',
      'fail',
      s.imagesFail(outside, pagesLabel(content.pagesWithImagesOutside)),
    );
  }
  const partial = contentPartial(content);
  if (partial) return make('images', 'unknown', partial);
  if (tagged + artifact === 0) return make('images', 'pass', s.imagesNone);
  return make('images', 'pass', s.imagesPass(tagged, artifact));
}

function checkText(document: DocumentFacts, facts: AccessibilityFacts): Finding {
  const content = facts.content;
  if (!content) return make('text', 'unknown', s.encryptedHidden);
  if (content.textOutside > 0) {
    if (!isTagged(document, facts)) return make('text', 'fail', s.textUntagged);
    return make(
      'text',
      'fail',
      s.textFail(content.textOutside, pagesLabel(content.pagesWithTextOutside)),
    );
  }
  if (content.unbalancedPages.length > 0) {
    return make('text', 'fail', s.textUnbalanced(pagesLabel(content.unbalancedPages)));
  }
  const partial = contentPartial(content);
  if (partial) return make('text', 'unknown', partial);
  if (content.textInside === 0) return make('text', 'pass', s.textNone);
  return make('text', 'pass', s.textPass(content.pagesScanned));
}

function checkLinked(document: DocumentFacts, facts: AccessibilityFacts): Finding {
  const structure = facts.structure;
  if (!isTagged(document, facts) || !structure) return make('linked', 'fail', s.linkedUntagged);
  // On a tree the walk did not finish, what it did not find may lie past the cap.
  if (structure.truncated && structure.markedContentRefs === 0) {
    return make('linked', 'unknown', s.structureStopped);
  }
  if (structure.markedContentRefs === 0) return make('linked', 'fail', s.linkedNoRefs);
  if (structure.repeatedElements) return make('linked', 'fail', s.linkedRepeated);
  if (!structure.parentTree) return make('linked', 'fail', s.linkedNoParentTree);
  const reached = new Set(structure.pagesReached);
  const missing = (facts.content?.pagesWithTaggedContent ?? []).filter(
    (page) => !reached.has(page),
  );
  if (missing.length > 0) {
    return structure.truncated
      ? make('linked', 'unknown', s.structureStopped)
      : make('linked', 'fail', s.linkedMissingPages(pagesLabel(missing)));
  }
  // A page that was not read may hold marked content the tree never reaches.
  if (!facts.content) return make('linked', 'unknown', s.encryptedHidden);
  const partial = contentPartial(facts.content);
  if (partial) return make('linked', 'unknown', partial);
  return make(
    'linked',
    'pass',
    s.linkedPass(structure.markedContentRefs, structure.pagesReached.length),
  );
}

function checkTabs(facts: AccessibilityFacts): Finding {
  const { tabs } = facts;
  const structure = new Set(tabs.structure);
  if (tabs.withAnnotations.length === 0) {
    return make('tabs', 'pass', s.tabsNoAnnotations);
  }
  const failing = tabs.withAnnotations.filter((page) => !structure.has(page));
  if (failing.length > 0) return make('tabs', 'fail', s.tabsFail(pagesLabel(failing)));
  return make('tabs', 'pass', s.tabsPass(tabs.withAnnotations.length));
}

function checkHeadings(document: DocumentFacts, facts: AccessibilityFacts): Finding {
  const structure = facts.structure;
  const count = isTagged(document, facts) && structure ? structure.headingCount : 0;
  if (count === 0) {
    if (document.pageCount < HEADING_PAGES) {
      return make('headings', 'unknown', s.headingsShort(document.pageCount));
    }
    // A heading may sit past the point where the walk stopped.
    if (isTagged(document, facts) && structure?.truncated) {
      return make('headings', 'unknown', s.structureStopped);
    }
    return make(
      'headings',
      'fail',
      isTagged(document, facts) ? s.headingsNone : s.headingsUntagged,
    );
  }
  const problem = headingProblem((structure as NonNullable<typeof structure>).headings);
  return problem
    ? make('headings', 'fail', problem)
    : make('headings', 'pass', s.headingsPass(count));
}

function checkTables(document: DocumentFacts, facts: AccessibilityFacts): Finding {
  const structure = facts.structure;
  if (!isTagged(document, facts) || !structure) return make('tables', 'unknown', s.tablesUntagged);
  const { total, withHeaderCells, pagesWithoutHeaderCells } = structure.tables;
  if (total === 0) return make('tables', 'pass', s.tablesNone);
  const without = total - withHeaderCells;
  if (without > 0) {
    return make(
      'tables',
      'fail',
      pagesWithoutHeaderCells.length > 0
        ? s.tablesFailOn(without, total, pagesLabel(pagesWithoutHeaderCells))
        : s.tablesFail(without, total),
    );
  }
  return make('tables', 'pass', s.tablesPass(total));
}

function checkFonts(resources: ResourceFacts | null): Finding {
  if (!resources) return make('fonts', 'unknown', s.encryptedHidden);
  // Type 3 fonts are drawn by the file's own procedures: there is nothing to embed.
  const fonts = resources.fonts.filter((font) => font.subtype !== 'Type3');
  const missing = fonts.filter((font) => !font.embedded);
  if (missing.length > 0) {
    const names = [...new Set(missing.map((font) => font.baseFont ?? s.unnamedFont))];
    return make('fonts', 'fail', s.fontsFail(missing.length, namesLabel(names)));
  }
  if (resources.truncated) return make('fonts', 'unknown', s.fontsStopped);
  if (fonts.length === 0) return make('fonts', 'pass', s.fontsNone);
  return make('fonts', 'pass', s.fontsPass(fonts.length));
}

function checkBookmarks(document: DocumentFacts): Finding {
  if (document.outlineItems > 0)
    return make('bookmarks', 'pass', s.bookmarksPass(document.outlineItems));
  if (document.pageCount < BOOKMARK_PAGES) {
    return make('bookmarks', 'pass', s.bookmarksShort(document.pageCount));
  }
  return make('bookmarks', 'fail', s.bookmarksFail(document.pageCount));
}

function checkPdfua(document: DocumentFacts, encrypted: boolean): Finding {
  const part = document.claims.pdfua;
  if (!part && document.hasXmp && encrypted) {
    return make('pdfua', 'unknown', s.pdfuaUnreadable);
  }
  return part ? make('pdfua', 'pass', s.pdfuaPass(part)) : make('pdfua', 'fail', s.pdfuaMissing);
}

const dangles = (u: UnresolvedFacts, entry: string) => u.entries.includes(entry);
const taggingUnread = (u: UnresolvedFacts) =>
  dangles(u, code`MarkInfo`) || dangles(u, code`StructTreeRoot`) || u.structure > 0;

/**
 * In an encrypted file, what each check rests on that may not have been read
 * (objects in an encrypted object stream resolve to nothing), and whether even
 * a pass rests on it. A check not listed rests on nothing that can be missed.
 */
const RESTS_ON: Partial<
  Record<CheckId, { unread: (u: UnresolvedFacts) => boolean; passToo: boolean }>
> = {
  // A tree with elements is tagged, whatever else could not be read.
  tagged: { unread: taggingUnread, passToo: false },
  language: { unread: (u) => dangles(u, code`Lang`), passToo: false },
  title: { unread: (u) => dangles(u, code`Info`) || dangles(u, code`Metadata`), passToo: false },
  displayTitle: { unread: (u) => dangles(u, code`ViewerPreferences`), passToo: false },
  figures: { unread: taggingUnread, passToo: true },
  linked: { unread: taggingUnread, passToo: true },
  headings: { unread: taggingUnread, passToo: true },
  tables: { unread: taggingUnread, passToo: true },
  roles: { unread: taggingUnread, passToo: true },
  tabs: { unread: (u) => u.pages > 0, passToo: true },
  fonts: { unread: (u) => u.resources > 0, passToo: true },
  // Bookmarks that were found, or a document too short to need them, pass whatever was missed.
  bookmarks: { unread: (u) => dangles(u, code`Outlines`) || u.document > 0, passToo: false },
  pdfua: { unread: (u) => dangles(u, code`Metadata`), passToo: false },
};

/** Checks whose pass depends on having walked the whole structure tree. */
const STRUCTURE_CHECKS = new Set<CheckId>(['figures', 'tables', 'headings', 'roles', 'linked']);

/** Every check, in a fixed order, from what the engine read. */
export function runChecks(result: AccessibilityInspection): Finding[] {
  const encryption = checkEncryption(result.header.encryption);
  const { document, accessibility: facts, resources } = result;
  if (!document || !facts) {
    const hidden = (Object.keys(META) as CheckId[])
      .filter((id) => id !== 'encryption')
      .map((id) => make(id, 'unknown', s.encryptedHidden));
    return [encryption, ...hidden];
  }
  const encrypted = result.encrypted;
  const findings = [
    checkTagging(document, facts),
    checkLanguage(document, facts, encrypted),
    checkTitle(document, facts, encrypted),
    checkDisplayTitle(facts),
    checkFigures(document, facts, resources),
    checkImages(facts),
    checkText(document, facts),
    checkLinked(document, facts),
    checkTabs(facts),
    checkHeadings(document, facts),
    checkTables(document, facts),
    checkRoles(facts),
    checkFonts(resources),
    checkBookmarks(document),
    checkPdfua(document, encrypted),
    encryption,
  ];
  // A walk that stopped at its cap has not seen the rest of the tree: what it saw cannot pass.
  const capped = facts.structure?.truncated
    ? findings.map((finding) =>
        finding.status === 'pass' && STRUCTURE_CHECKS.has(finding.id)
          ? make(finding.id, 'unknown', s.structureStopped)
          : finding,
      )
    : findings;
  // In a plain file a reference to nothing is damage, and absence is what any reader gets; in
  // an encrypted file the object is most likely there but unreadable without the password.
  if (!encrypted) return capped;
  const unresolved = facts.unresolved;
  return capped.map((finding) => {
    const rests = RESTS_ON[finding.id];
    if (!rests?.unread(unresolved)) return finding;
    if (finding.status === 'pass' && !rests.passToo) return finding;
    return make(finding.id, 'unknown', s.objectsUnreadable);
  });
}

const STATUS_WORD: Record<Status, string> = { pass: s.pass, fail: s.fail, unknown: s.unknown };
const STATUS_TONE: Record<Status, Tone> = { pass: 'ok', fail: 'danger', unknown: 'warn' };
const SEVERITY_RANK: Record<Severity, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };

type Group = { title: string; findings: Finding[] };

export function groupFindings(findings: readonly Finding[]): Group[] {
  const bySeverity = (a: Finding, b: Finding) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  const failed = findings.filter((finding) => finding.status === 'fail').sort(bySeverity);
  const must = failed.filter((finding) => SEVERITY_RANK[finding.severity] <= 1);
  const should = failed.filter((finding) => SEVERITY_RANK[finding.severity] > 1);
  const unknown = findings.filter((finding) => finding.status === 'unknown');
  const passed = findings.filter((finding) => finding.status === 'pass');
  return [
    { title: s.groupMust(must.length), findings: must },
    { title: s.groupShould(should.length), findings: should },
    { title: s.groupUnknown(unknown.length), findings: unknown },
    { title: s.groupPassed(passed.length), findings: passed },
  ].filter((group) => group.findings.length > 0);
}

function detailOf(finding: Finding): string {
  return s.detail(
    finding.lookedAt,
    finding.why,
    finding.status === 'fail' ? finding.fix : s.nothingToDo,
  );
}

export function markdownReport(
  fileName: string,
  summary: string,
  groups: readonly Group[],
): string {
  const lines = [s.reportHeading(fileName), '', summary, '', s.caveat];
  for (const group of groups) {
    lines.push('', s.reportGroup(group.title), '');
    for (const finding of group.findings) {
      lines.push(
        s.reportItem(finding.title, s.statusLine(STATUS_WORD[finding.status], finding.found)),
        s.reportDetail(detailOf(finding)),
      );
    }
  }
  return lines.join('\n');
}

function wasTruncated(result: AccessibilityInspection): boolean {
  const facts = result.accessibility;
  return Boolean(
    result.resources?.truncated || facts?.structure?.truncated || facts?.content?.truncated,
  );
}

export function buildReadout(result: AccessibilityInspection, fileName: string): Readout {
  const findings = runChecks(result);
  const count = (status: Status) => findings.filter((finding) => finding.status === status).length;
  const failed = count('fail');
  const unknown = count('unknown');
  const passed = count('pass');
  const groups = groupFindings(findings);
  const mustFix = findings.some(
    (finding) => finding.status === 'fail' && SEVERITY_RANK[finding.severity] <= 1,
  );
  const locked = result.document === null;
  const summary = locked ? s.summaryLocked : s.summary(failed, unknown, passed);
  const tone: Tone = mustFix ? 'danger' : failed > 0 || unknown > 0 ? 'warn' : 'ok';

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.failedStat, value: String(failed) },
        { label: s.unknownStat, value: String(unknown) },
        { label: s.passedStat, value: String(passed) },
        {
          label: s.pagesStat,
          value: result.document ? String(result.document.pageCount) : s.noValue,
        },
      ],
    },
    { kind: 'note', tone: 'info', text: s.caveat },
  ];
  if (wasTruncated(result)) sections.push({ kind: 'note', tone: 'warn', text: s.truncatedNote });
  for (const group of groups) {
    sections.push({
      kind: 'rows',
      title: group.title,
      rows: group.findings.map((finding) => ({
        label: finding.title,
        value: s.statusLine(STATUS_WORD[finding.status], finding.found),
        tone: STATUS_TONE[finding.status],
        hint: detailOf(finding),
      })),
    });
  }
  sections.push({
    kind: 'code',
    title: s.reportTitle,
    text: markdownReport(fileName, summary, groups),
    wrap: true,
  });
  return { summary: { tone, text: summary }, sections };
}
