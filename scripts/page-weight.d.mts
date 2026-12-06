/** Types for page-weight.mjs, so the end-to-end tests can hold loaded pages to the budgets. */
export function loadBudgets(root?: string): {
  shared: { total: number };
  home: { total: number };
  category: { total: number };
  page: { total: number };
  tool: { total: number; own: number; perToolInCategory: number };
  exceptions?: Record<string, { total: number; own?: number }>;
};

export function checkLoaded(
  outDir: string,
  route: string,
  urls: readonly string[],
  options?: {
    budgets?: ReturnType<typeof loadBudgets>;
    categories?: string[];
  },
): {
  scripts: string[];
  /** Gzip bytes of every script loaded. */
  total: number;
  /** `total` less the code shared by every page. */
  own: number;
  limits: { total: number; own?: number };
  /** What `pnpm weight` reads from the HTML and the tool loader alone. */
  staticTotal: number;
  failures: string[];
};
