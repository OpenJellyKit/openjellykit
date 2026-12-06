import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';
import noHardcodedStrings from './scripts/eslint/no-hardcoded-strings.mjs';

const NO_NETWORK =
  'Tools must not make network requests: user data never leaves the device. Read files with the File API; for self-hosted engine assets use the helpers in @/lib/vendor.';

const SITE_LINK = {
  name: 'next/link',
  message: "Import { Link } from '@/site/Link' instead: it prefetches on intent, not on sight.",
};

// Page-view counting has exactly one integration. A second import of the
// package would be a second, unredacted way for an address to leave the device.
const ANALYTICS_PACKAGE = {
  group: ['@vercel/analytics', '@vercel/analytics/*'],
  message:
    'Only src/site/SiteAnalytics.tsx may import the analytics package: it is the one integration, and it redacts what is sent.',
};

// Error reports likewise have exactly one integration, bundled on its own and
// loaded only after an error: an import anywhere else would put the library in
// the app's bundles and bypass the allow-list every report goes through.
const REPORTING_PACKAGE = {
  group: ['@sentry/*'],
  message:
    'Only src/site/error-reporter.ts may import the error-reporting library: it is the one integration, it is loaded only after an error, and every report goes through scrubEvent.',
};

const ENGINE_PACKAGES = {
  group: [
    'tesseract.js',
    'pdfjs-dist',
    'pdfjs-dist/*',
    '@neslinesli93/qpdf-wasm',
    '@neslinesli93/qpdf-wasm/*',
    // LGPL, allowed only as separate files loaded by URL (docs/DEPENDENCIES.md).
    'wasm-media-encoders',
    'wasm-media-encoders/*',
    'libheif-js',
    'libheif-js/*',
  ],
  message: 'Load this engine through its helper in @/lib/vendor so its assets stay self-hosted.',
};

/*
 * Import boundaries. docs/ARCHITECTURE.md, "Layers", is the prose version and
 * scripts/boundaries.test.mjs runs these rules against sample imports.
 *
 *   src/tools/<c>/<s>/   may use  @/ui, @/ui/<area>, @/shells, @/lib/*, @/engines/<family>
 *                        and its own folder; never another tool, the site, or
 *                        the shared strings catalogue
 *   src/engines/<f>/     may use  @/lib/*, other engines by @/engines/<family>;
 *                        never React, the UI kit, a shell, a tool or the site
 */
const TOOL_MESSAGES = {
  tool: 'A tool may not import another tool. Logic two tools share belongs in src/engines/<family>/ (import it as @/engines/<family>); a route that is another tool with different starting values is a preset.',
  parent:
    "A tool may not step out of its own folder: no '..' anywhere in an import path. Shared logic lives in @/engines/<family>.",
  site: 'Tools may only import from @/ui, @/shells, @/lib and @/engines.',
  strings:
    "A tool's words live in its own strings.ts (defineStrings from @/lib/strings). The shared catalogue belongs to the shells and the site.",
  engineFile: "Import an engine by its family: '@/engines/<family>'. Its other files are private.",
  uiFile: "Import a UI area by its name: '@/ui/<area>'. Its other files are private.",
};

// The site around the tools, by bare name and by any file inside.
const SITE_MODULES = ['site', 'app', 'generated', 'content', 'sw'].flatMap((name) => [
  `@/${name}`,
  `@/${name}/*`,
]);

const REMOTE_CODE =
  'Code comes from this site only: a module from another address would run code nobody reviewed, and sends a request.';

// A URL with a scheme ("https:", "data:") or a protocol-relative one ("//host").
// "node:" is Node's own modules, which tests use.
const REMOTE_MODULE = {
  regex: '^((?!node:)[a-zA-Z][a-zA-Z0-9+.-]*:|//)',
  message: REMOTE_CODE,
};

// '..' in any position: '../x', './../x' and '@/lib/../tools/x' all leave the
// folder, and the gitignore-style groups only see the first of them.
const PARENT_SEGMENT = '(^|/)\\.\\.(/|$)';

const TOOL_BOUNDARIES = [
  { group: ['@/tools', '@/tools/*', '@/tools/**'], message: TOOL_MESSAGES.tool },
  { regex: PARENT_SEGMENT, message: TOOL_MESSAGES.parent },
  { group: [...SITE_MODULES, '@/site.config'], message: TOOL_MESSAGES.site },
  REMOTE_MODULE,
  { group: ['@/strings', '@/strings/*'], message: TOOL_MESSAGES.strings },
  { group: ['@/engines/*/*'], message: TOOL_MESSAGES.engineFile },
  { group: ['@/ui/*/*'], message: TOOL_MESSAGES.uiFile },
  ENGINE_PACKAGES,
  ANALYTICS_PACKAGE,
  REPORTING_PACKAGE,
];

/*
 * no-restricted-imports sees only static imports and exports, and the docs
 * tell authors to load heavy code with `await import(...)`. These selectors
 * hold import() to the same boundaries. esquery's regular expressions cannot
 * contain a slash, so \x2F stands for one.
 */
const dynamicImport = (pattern, message) => ({
  selector: `ImportExpression[source.value=/${pattern}/]`,
  message,
});

const DYNAMIC_PARENT = '(^|\\x2F)\\.\\.(\\x2F|$)';
const DYNAMIC_SITE = '^@\\x2F(site|app|generated|content|sw)(\\x2F|$)|^@\\x2Fsite\\.config$';
const DYNAMIC_ENGINE_PACKAGES =
  '^(tesseract\\.js|pdfjs-dist|@neslinesli93\\x2Fqpdf-wasm|wasm-media-encoders|libheif-js)(\\x2F|$)';
const DYNAMIC_ANALYTICS = '^@vercel\\x2Fanalytics(\\x2F|$)';
const DYNAMIC_REPORTING = '^@sentry\\x2F';
const DYNAMIC_FRAMEWORK = '^(react|react-dom)(\\x2F|$)|^@\\x2F(ui|shells)(\\x2F|$)';

const LITERAL_IMPORT = {
  selector: "ImportExpression:not([source.type='Literal'])",
  message:
    'Write import() with a plain string, so the boundaries can be checked and the bundler can see what it loads.',
};

const TOOL_DYNAMIC_BOUNDARIES = [
  dynamicImport('^@\\x2Ftools(\\x2F|$)', TOOL_MESSAGES.tool),
  dynamicImport(DYNAMIC_PARENT, TOOL_MESSAGES.parent),
  dynamicImport(DYNAMIC_SITE, TOOL_MESSAGES.site),
  dynamicImport('^@\\x2Fstrings(\\x2F|$)', TOOL_MESSAGES.strings),
  dynamicImport('^@\\x2Fengines\\x2F[^\\x2F]+\\x2F', TOOL_MESSAGES.engineFile),
  dynamicImport('^@\\x2Fui\\x2F[^\\x2F]+\\x2F', TOOL_MESSAGES.uiFile),
  dynamicImport(DYNAMIC_ENGINE_PACKAGES, ENGINE_PACKAGES.message),
  dynamicImport(DYNAMIC_ANALYTICS, ANALYTICS_PACKAGE.message),
  dynamicImport(DYNAMIC_REPORTING, REPORTING_PACKAGE.message),
  LITERAL_IMPORT,
];

const FRAMEWORK_FREE = 'must stay framework-free so it can be unit tested and run in a worker.';

const ENGINE_MESSAGES = {
  framework: `An engine ${FRAMEWORK_FREE} Shared components live in src/ui/<area>/.`,
  tool: 'An engine never imports a tool: tools depend on engines, not the reverse.',
  family: "Import another engine by its family: '@/engines/<family>'.",
  site: 'Engines may only import from @/lib and other engines.',
};

/*
 * The browser's ways of talking to a server, by bare name and through the
 * global objects. The content security policy blocks most of them at run time
 * anyway, but not WebRTC: for RTCPeerConnection this rule is the only check.
 * It cannot see every spelling (an alias of window, Reflect.get); the policy
 * remains the guarantee for everything it governs.
 */
const NETWORK_APIS = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'RTCPeerConnection',
  'webkitRTCPeerConnection',
  'WebTransport',
];

const NETWORK_RULES = {
  'no-restricted-globals': [
    'error',
    ...NETWORK_APIS.map((name) => ({ name, message: NO_NETWORK })),
  ],
  'no-restricted-properties': [
    'error',
    { object: 'navigator', property: 'sendBeacon', message: NO_NETWORK },
    ...['window', 'globalThis', 'self'].flatMap((object) =>
      NETWORK_APIS.map((property) => ({ object, property, message: NO_NETWORK })),
    ),
  ],
};

/*
 * Selectors for no-restricted-syntax, which every tool and engine block sets
 * (a later block's list replaces an earlier one's, so each list includes
 * these). sendBeacon is caught on any object (window.navigator, an alias);
 * plain navigator.sendBeacon is no-restricted-properties' above.
 */
const NETWORK_SYNTAX = [
  {
    selector:
      "MemberExpression:matches([computed=false][property.name='sendBeacon'], [computed=true][property.value='sendBeacon']):not([object.type='Identifier'][object.name='navigator'])",
    message: NO_NETWORK,
  },
  {
    selector: 'ImportExpression[source.value=/^((?!node:)[a-zA-Z][a-zA-Z0-9+.-]*:|\\x2F\\x2F)/]',
    message: REMOTE_CODE,
  },
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  globalIgnores([
    '.next/**',
    'out/**',
    'next-env.d.ts',
    'src/generated/**',
    'public/vendor/**',
    'playwright-report/**',
    'test-results/**',
    'coverage/**',
  ]),
  {
    rules: {
      // Rendering untrusted HTML is the classic way a client-side tool leaks data.
      // Use <SafeHtml> from @/ui, which sanitises with DOMPurify.
      'react/no-danger': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // Native <img> is correct here: every image is a local blob or data URL.
      '@next/next/no-img-element': 'off',
    },
  },
  {
    // The three reviewed places allowed to write raw HTML.
    files: ['src/site/JsonLd.tsx', 'src/site/BootScript.tsx', 'src/ui/SafeHtml.tsx'],
    rules: { 'react/no-danger': 'off' },
  },
  {
    // One link for the whole site. The framework's own prefetches every link
    // the moment it is visible; ours waits until someone points at it.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/site/Link.tsx',
      'src/site/SiteAnalytics.tsx',
      'src/site/error-reporter.ts',
      'src/tools/**',
      'src/engines/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [SITE_LINK], patterns: [ANALYTICS_PACKAGE, REPORTING_PACKAGE] },
      ],
    },
  },
  {
    // The kit, its areas and the shells sit under every tool. They never
    // reach up into a tool or into the site around it.
    files: ['src/ui/**/*.{ts,tsx}', 'src/shells/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [SITE_LINK],
          patterns: [
            ANALYTICS_PACKAGE,
            REPORTING_PACKAGE,
            {
              group: ['@/tools/*', '@/tools/**'],
              message: 'Shared code never imports a tool: tools depend on it, not the reverse.',
            },
            {
              group: ['@/site/*', '@/app/*', '@/generated/*'],
              message: 'The kit and the shells do not know about the site around them.',
            },
          ],
        },
      ],
    },
  },
  {
    // A shell is built from the kit, never the other way round.
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [SITE_LINK],
          patterns: [
            ANALYTICS_PACKAGE,
            REPORTING_PACKAGE,
            {
              group: ['@/tools/*', '@/tools/**'],
              message: 'Shared code never imports a tool: tools depend on it, not the reverse.',
            },
            {
              group: ['@/site/*', '@/app/*', '@/generated/*'],
              message: 'The kit and the shells do not know about the site around them.',
            },
            {
              group: ['@/shells', '@/shells/*'],
              message: 'A shell is built from the kit. The kit and its areas do not import shells.',
            },
          ],
        },
      ],
    },
  },
  {
    // The two files that are each the single home of one of those imports.
    files: ['src/site/Link.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [ANALYTICS_PACKAGE, REPORTING_PACKAGE] }],
    },
  },
  {
    files: ['src/site/SiteAnalytics.tsx'],
    rules: {
      'no-restricted-imports': ['error', { paths: [SITE_LINK], patterns: [REPORTING_PACKAGE] }],
    },
  },
  {
    files: ['src/site/error-reporter.ts'],
    rules: {
      'no-restricted-imports': ['error', { paths: [SITE_LINK], patterns: [ANALYTICS_PACKAGE] }],
    },
  },
  {
    // A tool is a sealed unit: it may use the shared kit and shared engines,
    // never another tool or the site chrome. This is what keeps parallel tool
    // branches independent.
    files: ['src/tools/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: TOOL_BOUNDARIES }],
      'no-restricted-syntax': ['error', ...TOOL_DYNAMIC_BOUNDARIES, ...NETWORK_SYNTAX],
      ...NETWORK_RULES,
    },
  },
  {
    // logic.ts is framework-free so it can be unit tested and run in a worker.
    files: ['src/tools/**/logic.ts', 'src/tools/**/*.worker.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: `logic.ts ${FRAMEWORK_FREE}` },
            { name: 'react-dom', message: `logic.ts ${FRAMEWORK_FREE}` },
          ],
          patterns: [
            {
              group: ['react/*', 'react-dom/*', '@/ui', '@/ui/*', '@/shells', '@/shells/*'],
              message: `logic.ts ${FRAMEWORK_FREE}`,
            },
            ...TOOL_BOUNDARIES,
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        dynamicImport(DYNAMIC_FRAMEWORK, `logic.ts ${FRAMEWORK_FREE}`),
        ...TOOL_DYNAMIC_BOUNDARIES,
        ...NETWORK_SYNTAX,
      ],
    },
  },
  {
    // An engine is logic several tools share. It is framework-free, like a
    // tool's logic.ts, and it never knows which tools use it.
    files: ['src/engines/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: `An engine ${FRAMEWORK_FREE}` },
            { name: 'react-dom', message: `An engine ${FRAMEWORK_FREE}` },
            {
              name: 'lucide-react',
              message: 'An engine has no interface. Icons belong to the tool that shows them.',
            },
          ],
          patterns: [
            {
              group: [
                'react/*',
                'react-dom/*',
                '@/ui',
                '@/ui/*',
                '@/ui/**',
                '@/shells',
                '@/shells/*',
              ],
              message: ENGINE_MESSAGES.framework,
            },
            { group: ['@/tools', '@/tools/*', '@/tools/**'], message: ENGINE_MESSAGES.tool },
            { regex: PARENT_SEGMENT, message: ENGINE_MESSAGES.family },
            { group: ['@/engines/*/*'], message: ENGINE_MESSAGES.family },
            {
              group: [...SITE_MODULES, '@/site.config', '@/strings', '@/strings/*'],
              message: ENGINE_MESSAGES.site,
            },
            REMOTE_MODULE,
            ENGINE_PACKAGES,
            ANALYTICS_PACKAGE,
            REPORTING_PACKAGE,
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        dynamicImport(`${DYNAMIC_FRAMEWORK}|^lucide-react(\\x2F|$)`, ENGINE_MESSAGES.framework),
        dynamicImport('^@\\x2Ftools(\\x2F|$)', ENGINE_MESSAGES.tool),
        dynamicImport(DYNAMIC_PARENT, ENGINE_MESSAGES.family),
        dynamicImport('^@\\x2Fengines\\x2F[^\\x2F]+\\x2F', ENGINE_MESSAGES.family),
        dynamicImport(`${DYNAMIC_SITE}|^@\\x2Fstrings(\\x2F|$)`, ENGINE_MESSAGES.site),
        dynamicImport(DYNAMIC_ENGINE_PACKAGES, ENGINE_PACKAGES.message),
        dynamicImport(DYNAMIC_ANALYTICS, ANALYTICS_PACKAGE.message),
        dynamicImport(DYNAMIC_REPORTING, REPORTING_PACKAGE.message),
        LITERAL_IMPORT,
        ...NETWORK_SYNTAX,
      ],
      ...NETWORK_RULES,
    },
  },
  {
    // Words people read come from a strings table, so the site can be
    // translated without editing every tool again. docs/ADDING_A_TOOL.md, "Strings".
    files: [
      'src/tools/**/*.{ts,tsx}',
      'src/engines/**/*.{ts,tsx}',
      'src/shells/**/*.{ts,tsx}',
      'src/ui/**/*.{ts,tsx}',
      'src/site/**/*.{ts,tsx}',
      'src/app/**/*.{ts,tsx}',
      'src/lib/**/*.{ts,tsx}',
    ],
    ignores: [
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/*.e2e.ts',
      // Sample files for tests, built from bytes.
      '**/*.fixtures.ts',
      // A tool's page copy is already one object per route, and pure data.
      '**/meta.ts',
      '**/strings.ts',
      // Messages for tool authors, shown by tests and the build, never by the site.
      'src/lib/tool.ts',
      'src/lib/page-copy.ts',
      'src/site/registry.ts',
      // An inline script, held in a string.
      'src/site/BootScript.tsx',
      // Long-form documents. They are translated as whole pages, not string by string.
      'src/app/about/page.tsx',
      'src/app/privacy/page.tsx',
      'src/app/licenses/page.tsx',
      'src/app/terms/page.tsx',
      'src/app/contact/page.tsx',
      'src/app/methodology/page.tsx',
      'src/app/verify/page.tsx',
    ],
    plugins: { toolbox: { rules: { 'no-hardcoded-strings': noHardcodedStrings } } },
    rules: { 'toolbox/no-hardcoded-strings': 'error' },
  },
  {
    files: ['scripts/**/*.mjs', 'e2e/**/*.ts', 'src/tools/**/*.e2e.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // Tests feed hostile input to the code under test, including script URLs.
    files: ['**/*.test.ts', '**/*.test.mjs', 'e2e/**/*.ts', '**/*.e2e.ts'],
    rules: { 'no-script-url': 'off' },
  },
]);
