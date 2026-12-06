// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_OFFER_EVENT } from '@/lib/file-entry';
import { registerFileTarget, registerTextTarget } from '@/lib/file-targets';
import { deliverFiles, deliverText, toolOnPage, toolReady } from './file-delivery';
import { DROP_SURFACE_ID } from './file-entry-ids';
import { isOpenFileShortcut } from './palette-shortcut';

/*
 * Putting files into whatever tool is on the page. The page here is the
 * markup ToolPage renders around a tool; the tool is stood in for by the
 * three things a real one can offer: a registered target, a plain file
 * input, a text field.
 */

const pdf = (name = 'a.pdf') => new File(['%PDF-'], name, { type: 'application/pdf' });
const png = (name = 'b.png') => new File(['x'], name, { type: 'image/png' });
const txt = (name: string, text: string) => new File([text], name, { type: 'text/plain' });

let cleanups: (() => void)[] = [];

function page(html: string, attributes = 'data-drop-label="Drop to use in Merge PDF"') {
  document.body.innerHTML = `<section aria-label="Merge PDF" data-tool="pdf/merge-pdf" ${attributes}>${html}<span data-tool-ready hidden></span></section>`;
  const found = toolOnPage();
  if (!found) throw new Error('no tool on the page');
  return found;
}

beforeEach(() => {
  // jsdom has no DataTransfer; a list that an input accepts as its files is all that is needed.
  class Transfer {
    #files: File[] = [];
    items = { add: (file: File) => this.#files.push(file) };
    get files() {
      return this.#files;
    }
  }
  vi.stubGlobal('DataTransfer', Transfer);
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups = [];
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('the tool on the page', () => {
  it('is read from the page itself', () => {
    expect(page('')).toMatchObject({ id: 'pdf/merge-pdf', title: 'Merge PDF', takesFiles: true });
    expect(page('', '').takesFiles).toBe(false);
    document.body.innerHTML = '<main><h1>About</h1></main>';
    expect(toolOnPage()).toBeNull();
  });

  it('is ready once its code has rendered, at its own address', async () => {
    page('');
    // jsdom sits at about:blank, which is not this tool's address: never ready.
    expect(await toolReady(120)).toBeNull();
  });

  it('is not called ready before its targets have registered', async () => {
    const tool = page('');
    history.replaceState(null, '', '/pdf/merge-pdf/');
    const started = performance.now();
    // The tool's effect runs a moment after it renders.
    setTimeout(() => {
      cleanups.push(
        registerFileTarget({
          toolId: tool.id,
          accept: [],
          multiple: true,
          paste: true,
          takeFiles: vi.fn(),
        }),
      );
    }, 60);
    expect((await toolReady())?.id).toBe('pdf/merge-pdf');
    expect(performance.now() - started).toBeGreaterThanOrEqual(50);
    // A tool with nothing to register is not waited for long.
    for (const cleanup of cleanups.splice(0)) cleanup();
    const again = performance.now();
    expect(await toolReady()).not.toBeNull();
    expect(performance.now() - again).toBeLessThan(1500);
    history.replaceState(null, '', '/');
  });
});

describe('files', () => {
  it('go to the tool’s registered targets, shared out in page order', async () => {
    const tool = page('');
    const first = vi.fn();
    const second = vi.fn();
    cleanups.push(
      registerFileTarget({
        toolId: tool.id,
        accept: ['.pdf'],
        multiple: false,
        paste: true,
        takeFiles: first,
      }),
      registerFileTarget({
        toolId: tool.id,
        accept: ['.pdf'],
        multiple: false,
        paste: true,
        takeFiles: second,
      }),
    );
    const [a, b, c, image] = [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf'), png()];
    const delivered = await deliverFiles(tool, [a, image, b, c]);
    expect(first).toHaveBeenCalledWith([a]);
    expect(second).toHaveBeenCalledWith([b]);
    expect(delivered.taken).toEqual([a, b]);
    expect(delivered.left).toEqual([image, c]);
  });

  it('never go to another page’s target, nor wake a target with nothing for it', async () => {
    const tool = page('');
    const other = vi.fn();
    const mine = vi.fn();
    cleanups.push(
      registerFileTarget({
        toolId: 'image/other',
        accept: [],
        multiple: true,
        paste: true,
        takeFiles: other,
      }),
      registerFileTarget({
        toolId: tool.id,
        accept: ['.pdf'],
        multiple: true,
        paste: true,
        takeFiles: mine,
      }),
    );
    const delivered = await deliverFiles(tool, [png()]);
    expect(other).not.toHaveBeenCalled();
    expect(mine).not.toHaveBeenCalled();
    expect(delivered.taken).toEqual([]);
  });

  it('leave out targets that asked not to get pasted files', async () => {
    const tool = page('');
    const shy = vi.fn();
    cleanups.push(
      registerFileTarget({
        toolId: tool.id,
        accept: [],
        multiple: true,
        paste: false,
        takeFiles: shy,
      }),
    );
    expect((await deliverFiles(tool, [pdf()], { pasted: true })).taken).toEqual([]);
    expect(shy).not.toHaveBeenCalled();
  });

  it('wait when the tool takes them but is in the middle of something', async () => {
    const tool = page('<input type="file" disabled>');
    const busy = vi.fn();
    cleanups.push(
      registerFileTarget({
        toolId: tool.id,
        accept: ['.pdf'],
        multiple: true,
        paste: true,
        paused: true,
        takeFiles: busy,
      }),
    );
    const [a, image] = [pdf(), png()];
    // Not refused: left with the caller, and said to be waiting on the tool.
    expect(await deliverFiles(tool, [a, image])).toEqual({
      taken: [],
      left: [a, image],
      paused: true,
    });
    expect(busy).not.toHaveBeenCalled();
    // A file the tool would not take anyway is not "waiting" for anything.
    expect(await deliverFiles(tool, [image])).toEqual({ taken: [], left: [image] });

    // A second place of the same tool that is open takes its share as usual.
    const open = vi.fn();
    cleanups.push(
      registerFileTarget({
        toolId: tool.id,
        accept: ['.pdf'],
        multiple: false,
        paste: true,
        takeFiles: open,
      }),
    );
    const b = pdf('b.pdf');
    expect(await deliverFiles(tool, [a, b])).toEqual({ taken: [a], left: [b] });
    expect(open).toHaveBeenCalledWith([a]);
    expect(busy).not.toHaveBeenCalled();
  });

  it('go into a plain file input when the tool registered nothing', async () => {
    const tool = page('<input type="file" accept=".pdf,application/pdf">');
    const input = tool.section.querySelector('input') as HTMLInputElement;
    let chosen: File[] = [];
    Object.defineProperty(input, 'files', {
      set: (files: File[]) => (chosen = files),
      get: () => chosen,
    });
    const changed = vi.fn();
    tool.section.addEventListener('change', changed);

    const [a, b, image] = [pdf('a.pdf'), pdf('b.pdf'), png()];
    const delivered = await deliverFiles(tool, [a, image, b]);
    // Not `multiple`: one file, as the picker would have allowed.
    expect(chosen).toEqual([a]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(delivered).toEqual({ taken: [a], left: [image, b] });
  });

  it('skip a disabled input, and an input that accepts none of them', async () => {
    expect((await deliverFiles(page('<input type="file" disabled>'), [pdf()])).taken).toEqual([]);
    expect((await deliverFiles(page('<input type="file" accept=".jpg">'), [pdf()])).taken).toEqual(
      [],
    );
  });

  it('are read as text for a tool that declares text files and shows only a text field', async () => {
    const tool = page('<textarea></textarea>');
    const takeText = vi.fn();
    cleanups.push(
      registerTextTarget({ toolId: tool.id, accept: ['text/plain', '.txt'], takeText }),
    );
    const note = txt('note.txt', 'from a file');
    const delivered = await deliverFiles(tool, [png(), note]);
    expect(takeText).toHaveBeenCalledWith('from a file');
    expect(delivered.taken).toEqual([note]);
    expect(delivered.left).toHaveLength(1);
  });

  it('are not read as text when the tool never said it reads files, or the file is too large', async () => {
    const tool = page('');
    const takeText = vi.fn();
    cleanups.push(registerTextTarget({ toolId: tool.id, takeText }));
    expect((await deliverFiles(tool, [txt('a.txt', 'x')])).taken).toEqual([]);

    cleanups.push(registerTextTarget({ toolId: tool.id, accept: ['.txt'], takeText }));
    const huge = txt('huge.txt', 'x');
    Object.defineProperty(huge, 'size', { value: 6 * 1024 * 1024 });
    expect((await deliverFiles(tool, [huge])).taken).toEqual([]);
    expect(takeText).not.toHaveBeenCalled();
  });

  it('are all left when the page has nowhere to put them, and nothing happens for none', async () => {
    const tool = page('<p>No inputs here</p>');
    const files = [pdf(), png()];
    expect(await deliverFiles(tool, files)).toEqual({ taken: [], left: files });
    expect(await deliverFiles(tool, [])).toEqual({ taken: [], left: [] });
  });
});

describe('text', () => {
  it('goes to the tool’s text target', () => {
    const tool = page('<textarea></textarea>');
    const takeText = vi.fn();
    cleanups.push(registerTextTarget({ toolId: tool.id, takeText }));
    expect(deliverText(tool, '{"a":1}')).toBe(true);
    expect(takeText).toHaveBeenCalledWith('{"a":1}');
    expect(tool.section.querySelector('textarea')?.value).toBe('');
  });

  it('is typed into the first text field otherwise, so the tool’s own handler runs', () => {
    const tool = page(
      '<input type="checkbox"><input type="text" readonly><input type="text" maxlength="5"><textarea></textarea>',
    );
    const typed = vi.fn();
    tool.section.addEventListener('input', typed);
    expect(deliverText(tool, '#1a2b3c and more')).toBe(true);
    const field = tool.section.querySelector<HTMLInputElement>('input[maxlength]');
    // Never more than the field would have let a person type.
    expect(field?.value).toBe('#1a2b');
    expect(typed).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(field);
  });

  it('says so when the tool has no field for it', () => {
    expect(deliverText(page('<button>Go</button>'), 'text')).toBe(false);
  });
});

describe('the open-file shortcut', () => {
  const key = (init: Partial<KeyboardEvent> & { key: string }) =>
    ({
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      target: document.body,
      ...init,
    }) as KeyboardEvent;

  it('is Ctrl or Cmd with O, and nothing else', () => {
    expect(isOpenFileShortcut(key({ key: 'o', ctrlKey: true }))).toBe(true);
    expect(isOpenFileShortcut(key({ key: 'O', metaKey: true }))).toBe(true);
    expect(isOpenFileShortcut(key({ key: 'o' }))).toBe(false);
    expect(isOpenFileShortcut(key({ key: 'o', ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isOpenFileShortcut(key({ key: 'o', ctrlKey: true, altKey: true }))).toBe(false);
    expect(isOpenFileShortcut(key({ key: 'p', ctrlKey: true }))).toBe(false);
  });

  it('is left alone while the person is typing', () => {
    for (const html of ['<input>', '<textarea></textarea>', '<select></select>']) {
      document.body.innerHTML = html;
      const target = document.body.firstElementChild as HTMLElement;
      expect(isOpenFileShortcut(key({ key: 'o', ctrlKey: true, target })), html).toBe(false);
    }
  });
});

describe('the listener every page carries', () => {
  const source = readFileSync(path.join(process.cwd(), 'src/site/FileLayer.tsx'), 'utf8');

  it('names the drag surface and the offer event exactly as the rest of the site does', () => {
    // It writes them out instead of importing them, to stay small.
    expect(source).toContain(`const SURFACE_ID = '${DROP_SURFACE_ID}';`);
    expect(source).toContain(`const OFFER_EVENT = '${FILE_OFFER_EVENT}';`);
  });

  it('imports nothing that would load the launcher, the kind table or any words with it', () => {
    const imports = [...source.matchAll(/^import (?!type )[^;]*? from '([^']+)';/gms)].map(
      (match) => match[1],
    );
    expect(imports.sort()).toEqual([
      './file-inbox',
      './lazy-chrome',
      './palette-shortcut',
      'react',
    ]);
  });
});
