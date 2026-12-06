import { afterEach, describe, expect, it } from 'vitest';
import {
  code,
  currentLocale,
  declaredNamespaces,
  defineStrings,
  plural,
  registerStrings,
  setLocale,
  stringsFor,
} from './strings';

const english = {
  title: 'Options',
  greeting: (name: string) => `Hello, ${name}.`,
  files: (count: number) => plural(count, { one: '1 file', other: `${count} files` }),
};

afterEach(() => {
  setLocale('en');
  registerStrings('test/strings', 'xx', null);
});

describe('defineStrings', () => {
  it('answers in English when nothing else is registered', () => {
    const s = defineStrings('test/strings', english);
    expect(s.title).toBe('Options');
    expect(s.greeting('Ada')).toBe('Hello, Ada.');
    expect(Object.keys(s)).toEqual(['title', 'greeting', 'files']);
    expect(declaredNamespaces()).toContain('test/strings');
  });

  it('rejects a namespace that could not name a file or a tool', () => {
    for (const bad of ['', 'Code/Base64', 'code base64', '/code', 'code/', 'code//x']) {
      expect(() => defineStrings(bad, {}), bad).toThrow(/not a valid namespace/);
    }
  });

  it('answers in another language once it is registered and chosen', () => {
    const s = defineStrings('test/strings', english);
    registerStrings<typeof english>('test/strings', 'xx', {
      title: 'Opciones',
      greeting: (name) => `Hola, ${name}.`,
    });
    // Registered but not chosen: still English.
    expect(s.title).toBe('Options');

    setLocale('xx');
    expect(currentLocale()).toBe('xx');
    expect(s.title).toBe('Opciones');
    expect(s.greeting('Ada')).toBe('Hola, Ada.');
  });

  it('keeps the English for whatever a translation leaves out', () => {
    const s = defineStrings('test/strings', english);
    registerStrings<typeof english>('test/strings', 'xx', { title: 'Opciones' });
    setLocale('xx');
    expect(s.greeting('Ada')).toBe('Hello, Ada.');
  });

  it('resolves when a string is read, so a table declared earlier still changes', () => {
    const s = defineStrings('test/strings', english);
    const before = s.title;
    registerStrings<typeof english>('test/strings', 'xx', { title: 'Opciones' });
    setLocale('xx');
    expect([before, s.title]).toEqual(['Options', 'Opciones']);
    registerStrings('test/strings', 'xx', null);
    expect(s.title).toBe('Options');
  });
});

describe('stringsFor', () => {
  it('gives the table in a named language without changing the current one', () => {
    const s = defineStrings('test/strings', english);
    registerStrings<typeof english>('test/strings', 'xx', { title: 'Opciones' });
    const translated = stringsFor(s, 'xx');
    expect(translated.title).toBe('Opciones');
    expect(translated.greeting('Ada')).toBe('Hello, Ada.');
    expect(s.title).toBe('Options');
    expect(currentLocale()).toBe('en');
  });

  it('refuses an object it did not make', () => {
    expect(() => stringsFor({ title: 'x' }, 'xx')).toThrow(/not a table/);
  });
});

describe('plural', () => {
  it('chooses by the rules of the language', () => {
    const s = defineStrings('test/strings', english);
    expect([s.files(0), s.files(1), s.files(2)]).toEqual(['0 files', '1 file', '2 files']);
    // Polish has a form for 2 to 4 that English lacks.
    const forms = { one: 'plik', few: 'pliki', many: 'plików', other: 'pliku' };
    expect([1, 3, 5].map((count) => plural(count, forms, 'pl'))).toEqual([
      'plik',
      'pliki',
      'plików',
    ]);
  });

  it('falls back to "other" when a form is missing', () => {
    expect(plural(1, { other: 'items' })).toBe('items');
  });
});

describe('code', () => {
  it('builds the same text a plain template would', () => {
    const value = 'red';
    expect(code`background: ${value}; margin: ${4}px;`).toBe('background: red; margin: 4px;');
    expect(code`plain`).toBe('plain');
  });
});
