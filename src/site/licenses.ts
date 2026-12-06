/**
 * Shape of the report that scripts/generate-licenses.mjs writes to
 * src/generated/licenses.ts for the /licenses/ page.
 *
 * The report holds names, versions, licences and links only. The licence texts
 * themselves are static files (public/notices/ and the files beside each engine
 * in public/vendor/), so none of that text is ever part of a script bundle.
 * Only server components may import the generated module.
 */

export type NoticeLink = { label: string; href: string };

/** One exact commit of a public repository. */
export type SourceReference = {
  /** Short form for display: "owner/repo at 0123456789". */
  label: string;
  /** Address of the repository at that commit. */
  href: string;
  commit: string;
  /** How the commit was identified: a tag, a registry field, a release commit. */
  basis: string;
};

export type PackageNotice = {
  name: string;
  version: string;
  /** The licence that applies, as an SPDX expression. */
  license: string;
  /** What package.json declares, when that differs: a choice, or a corrected field. */
  declared?: string;
  /** Its first copyright line, or the author named in package.json. */
  credit?: string;
  /** Address of the file with its full licence and notice texts. */
  notice: string;
  /** Named in package.json, as opposed to brought in by another package. */
  direct: boolean;
  note?: string;
  /** Shipped under a named exception to the permissive-only rule. */
  copyleft?: boolean;
};

export type EnginePackage = {
  name: string;
  version: string;
  license: string;
  role: string;
  /** Address of the folder its files are served from. */
  folder: string;
  texts: NoticeLink[];
  source: SourceReference;
  note?: string;
  build?: { command: string; files: NoticeLink[] };
};

export type EngineComponent = {
  name: string;
  version: string;
  license: string;
  note?: string;
  copyleft?: boolean;
  source?: SourceReference;
  texts: NoticeLink[];
};

export type EngineNotice = {
  id: string;
  title: string;
  summary: string;
  packages: EnginePackage[];
  toolchain?: string;
  /** Configure options the engine was built with. */
  options?: string[];
  buildNote?: string;
  components: EngineComponent[];
};

/** A library under the GNU LGPL inside an engine served as separate files. */
export type LgplLibrary = {
  name: string;
  version: string;
  license: string;
  /** Its copyright notices, each with the upstream file it was read from. */
  copyright: (NoticeLink & { notice: string })[];
  /** Its source: the upstream repository at the tag or commit that was built. */
  source: SourceReference;
  /** The licence texts served beside it. */
  texts: NoticeLink[];
};

/** An engine allowed under the LGPL only as separate, unmodified files. */
export type LgplNotice = {
  id: string;
  title: string;
  /** The separate-file policy condition, word for word. */
  condition: string;
  /** The files that hold it, served unmodified. */
  files: (NoticeLink & { bytes: number; sha256: string })[];
  libraries: LgplLibrary[];
  /** The record of how the served files were built, beside them. */
  sourceRecord: NoticeLink;
  /** The repository and commit of the build the files come from. */
  build: SourceReference;
};

/** A copy of another project that a package bundles into the site's scripts. */
export type BundledComponent = {
  name: string;
  version: string;
  license: string;
  credit?: string;
  /** Address of the file with its licence texts. */
  notice: string;
  /** What it is and where it sits inside the package that carries it. */
  note: string;
  source?: SourceReference;
};

export type BundledNotice = {
  id: string;
  title: string;
  summary: string;
  /** The installed package that carries these copies. */
  carrier: { name: string; version: string };
  components: BundledComponent[];
};

export type LicenseReport = {
  /** Packages per licence, most common first. */
  counts: { license: string; packages: number }[];
  packages: PackageNotice[];
  /** Packages that are typefaces or icon sets, with what the site uses them for. */
  fontsAndIcons: { name: string; summary: string }[];
  engines: EngineNotice[];
  /** The LGPL libraries, served only as separate files. */
  lgpl: LgplNotice[];
  /** Copies of other projects that packages bundle into the site's own scripts. */
  bundled: BundledNotice[];
  /** Every package notice in one file. */
  allNotices: { href: string; bytes: number };
  /** Checksums of every file served under /vendor/. */
  manifest: { href: string; files: number };
};
