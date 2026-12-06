import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/typescript-to-javascript', {
  inputLabel: 'TypeScript',
  inputPlaceholder: 'Paste TypeScript here, or drop a .ts or .tsx file',
  outputLabel: 'JavaScript',
  jsx: 'JSX',
  jsxNone: 'None (.ts)',
  jsxPreserve: 'Keep JSX (.tsx)',
  jsxAutomatic: 'React automatic runtime',
  jsxClassic: 'createElement calls',
  jsxHelp: 'None reads <Type>value as a type assertion; the other choices read the file as TSX.',
  importSource: 'JSX import source',
  pragma: 'Element function',
  fragmentPragma: 'Fragment',
  modules: 'Modules',
  esm: 'ES modules',
  commonjs: 'CommonJS',
  keepUnusedImports: 'Keep imports used only as types',
  keepUnusedImportsHelp:
    'Off: imports that end up unused once types are gone are removed, as TypeScript does by default.',
  layout: 'Layout',
  layoutKeep: 'As written',
  layoutReformat: 'Reformatted',
  layoutHelp:
    'As written keeps every statement on its original line; Reformatted lays the result out again.',
  converted: 'Types removed. They were not checked, and newer syntax is left as written.',
  onlyTypes: 'The input holds only types, so no JavaScript remains.',
  decoratorsKept:
    'Decorators are left as written: this converter does not compile them, so the result needs a runtime or build step that supports them.',
  constEnums:
    'Each const enum became an ordinary enum object; uses of its members are not replaced by their values.',
  notFormatted: 'The result could not be reformatted, so it is shown as converted.',
  syntaxError: 'This TypeScript could not be read, so nothing was converted.',
  atLineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  hintJsx: 'If this file contains JSX, choose one of the JSX options.',
  hintTypeAssertion:
    'In a file read as TSX, <Type>value is JSX. Write value as Type, or set JSX to None.',
  hintParameterDecorator: 'Decorators on parameters are not supported by this converter.',
  namespaceWithValues: (line: number, column: number) =>
    `The namespace at line ${line}, column ${column} holds values, which this converter cannot compile.`,
  namespaceDetail:
    'Only namespaces that hold nothing but types, or that are declared with declare, can be removed. Move the values out of the namespace into ordinary exports, then convert again.',
  badImportSource: 'The JSX import source must be a package name, such as react or preact.',
  badPragma: (value: string) =>
    `“${value}” is not a function name. Use an identifier or a dotted path such as React.createElement.`,
  sample: `import type { Request, Response } from './http';
import { randomUUID } from 'node:crypto';

export enum Status {
  Active = 'active',
  Suspended = 'suspended',
}

interface User {
  id: string;
  name: string;
  status: Status;
  tags?: readonly string[];
}

export class UserStore<T extends User = User> {
  private readonly users = new Map<string, T>();

  constructor(private readonly maxUsers: number = 1_000) {}

  add(user: Omit<T, 'id'>): T {
    if (this.users.size >= this.maxUsers) throw new Error('Store is full');
    const created = { ...user, id: randomUUID() } as T;
    this.users.set(created.id, created);
    return created;
  }

  find(id: string): T | undefined {
    return this.users.get(id) ?? undefined;
  }
}

export function handle(req: Request, res: Response): void {
  const name = req.query?.name as string | undefined;
  res.send(name!.trim());
}
`,
});
