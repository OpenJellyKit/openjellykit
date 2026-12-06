/**
 * Where every word the interface shows is looked up.
 *
 * A module declares its strings once, in English, as a flat table:
 *
 *   export const s = defineStrings('code/base64', {
 *     direction: 'Direction',
 *     decodedBytes: (count: number) => `This decodes to ${count} bytes of binary data.`,
 *   });
 *
 * and uses them as `s.direction` and `s.decodedBytes(12)`. The table is typed
 * from the English: a missing key or a wrong argument is a compile error.
 * A string that depends on a number or a name is a function, so each language
 * can order the words and choose plurals its own way.
 *
 * English is the only language today. A second one is added without touching
 * the modules that declare strings:
 *
 *   registerStrings('code/base64', 'de', { direction: 'Richtung' });
 *   setLocale('de');
 *
 * Anything a translation leaves out stays English. A lookup is resolved when
 * the string is read, not when it is declared, so the order in which modules
 * load does not matter as long as the locale is set before anything renders.
 * There is no message parser and no runtime beyond this file: the whole
 * mechanism is a property read.
 *
 * Framework-free: usable from logic.ts, workers, engines, shells and server
 * components alike.
 */

export type StringValue = string | ((...args: never[]) => string);
export type StringTable = Readonly<Record<string, StringValue>>;

/** The replacements another language may supply for a table. */
export type Translation<T extends StringTable> = {
  readonly [K in keyof T]?: T[K] extends (...args: infer A) => string
    ? (...args: A) => string
    : string;
};

/** Every language the site is built in. Adding one starts here. */
export const LOCALES = ['en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

type AnyTable = Readonly<Record<string, StringValue>>;

const NAMESPACE = /^[a-z0-9]+(?:[-/][a-z0-9]+)*$/;
/** locale -> namespace -> replacements */
const translations = new Map<string, Map<string, AnyTable>>();
/** Which namespace and English a table was declared with, for `stringsFor`. */
const declared = new WeakMap<object, { namespace: string; english: AnyTable }>();
const namespaces = new Set<string>();
let active: string = DEFAULT_LOCALE;

function view<T extends StringTable>(namespace: string, english: T, locale: () => string): T {
  const table = {} as Record<string, StringValue>;
  for (const key of Object.keys(english)) {
    Object.defineProperty(table, key, {
      enumerable: true,
      get: () => translations.get(locale())?.get(namespace)?.[key] ?? english[key],
    });
  }
  declared.set(table, { namespace, english });
  return table as T;
}

/**
 * Declares the strings of one module. `namespace` identifies the table to
 * translators and must be unique: a tool uses its id (`code/base64`), an
 * engine `engines/<family>`, shared code `shells/<shell>`, `ui`,
 * `site/<area>`, `lib/<module>`.
 */
export function defineStrings<T extends StringTable>(namespace: string, english: T): T {
  if (!NAMESPACE.test(namespace)) {
    throw new Error(`defineStrings: "${namespace}" is not a valid namespace`);
  }
  namespaces.add(namespace);
  return view(namespace, english, () => active);
}

/** Namespaces declared so far. For tests and for tooling that checks translations. */
export function declaredNamespaces(): string[] {
  return [...namespaces].sort();
}

/**
 * Supplies one language's strings for a namespace. Pass `null` to remove
 * them. Whatever the translation leaves out stays English.
 */
export function registerStrings<T extends StringTable>(
  namespace: string,
  locale: string,
  translation: Translation<T> | null,
): void {
  let forLocale = translations.get(locale);
  if (!forLocale) {
    forLocale = new Map();
    translations.set(locale, forLocale);
  }
  if (translation === null) forLocale.delete(namespace);
  else forLocale.set(namespace, translation as AnyTable);
}

/**
 * Chooses the language every table answers in from now on. In the browser a
 * page has one language, so this is called once, before anything renders.
 */
export function setLocale(locale: string): void {
  active = locale;
}

export function currentLocale(): string {
  return active;
}

/**
 * The same table in a named language, whatever `setLocale` says. For code
 * that renders several languages in one process (the static build), where a
 * single current language would be shared between pages.
 */
export function stringsFor<T extends StringTable>(table: T, locale: string): T {
  const origin = declared.get(table);
  if (!origin) throw new Error('stringsFor: not a table made by defineStrings');
  return view(origin.namespace, origin.english as T, () => locale);
}

const PLURAL_RULES = new Map<string, Intl.PluralRules>();

/**
 * Chooses a plural form with the language's own rules. English needs `one`
 * and `other`; other languages may supply `zero`, `two`, `few` and `many`.
 *
 *   files: (count: number) => plural(count, { one: '1 file', other: `${count} files` })
 */
export function plural(
  count: number,
  forms: { other: string } & Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>>,
  locale: string = active,
): string {
  let rules = PLURAL_RULES.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    PLURAL_RULES.set(locale, rules);
  }
  return forms[rules.select(count)] ?? forms.other;
}

/**
 * Marks a template as code the tool writes out (CSS, SQL, a file name, a
 * storage key), not language. It changes nothing at run time; it tells the
 * hard-coded-strings lint rule that the words inside are not for translating.
 *
 *   code`background: ${value};`
 */
export function code(parts: TemplateStringsArray, ...values: unknown[]): string {
  let out = parts[0] ?? '';
  for (let index = 0; index < values.length; index += 1) {
    out += String(values[index]) + (parts[index + 1] ?? '');
  }
  return out;
}
