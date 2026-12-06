import { describe, expect, it } from 'vitest';
import { acceptList } from '@/lib/file-kinds';
import { kindOfFile, routesFor } from '@/lib/file-routes';
import { routeTools } from './file-routes';

const tools = routeTools();
const here = (id: string, kinds: string[]) => ({ href: `/${id}/`, accept: acceptList(kinds) });
const first = (name: string, at: { href: string; accept: string[] }) => {
  const kind = kindOfFile({ name, type: '' });
  return kind ? routesFor(kind, tools, at).map((route) => route.href) : [];
};

describe('routes for refused files, over the real registry', () => {
  it('sends a photo given to Merge PDF to Images to PDF', () => {
    expect(first('holiday.jpg', here('pdf/merge-pdf', ['application/pdf']))[0]).toBe(
      '/pdf/images-to-pdf/',
    );
  });

  it('lists tools, never presets, and every one takes some file', () => {
    expect(tools.length).toBeGreaterThan(100);
    expect(tools.some((tool) => tool.href === '/image/png-to-jpg/')).toBe(false);
    for (const tool of tools) {
      expect(tool.accepts.length, tool.href).toBeGreaterThan(0);
      expect(tool.action.length, tool.href).toBeGreaterThan(1);
    }
  });

  it('has somewhere to send every everyday kind of file', () => {
    const textTool = here('text/word-counter', ['text/plain']);
    for (const name of ['a.pdf', 'a.png', 'a.heic', 'a.mp4', 'a.mp3', 'a.zip', 'a.csv', 'a.docx']) {
      expect(first(name, textTool).length, name).toBeGreaterThan(0);
    }
  });
});
