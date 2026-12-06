/** Types for e2e-selection.mjs, so the Playwright configuration and specs can use it. */
export type Selection = {
  version: 1;
  full: boolean;
  /** The tool routes to visit. */
  tools: string[];
  /** The tool.e2e.ts files to run, as repository-relative paths. */
  toolSpecs: string[];
  /** The cross-engine specs to keep in WebKit and Firefox. */
  crossEngineSpecs: string[];
};

export const SELECTION_ENV: 'E2E_SELECTION';
export const CROSS_ENGINE_SPECS: string[];
export function parseSelection(value: unknown, where?: string): Selection;
/** The narrowed selection E2E_SELECTION names, or null for a full run. */
export function readSelection(
  env?: Record<string, string | undefined>,
  cwd?: string,
): Selection | null;
export function fileMatcher(file: string): RegExp;
export const SCANS_EVERY_PAGE: string[];
export const CROSS_ENGINE_SCANS: string[];
export function shouldScanAccessibility(options: {
  route: string;
  projectName: string;
  presetOf?: string | null;
  testedToolIds?: ReadonlySet<string> | null;
  everyEngine?: boolean;
}): boolean;
