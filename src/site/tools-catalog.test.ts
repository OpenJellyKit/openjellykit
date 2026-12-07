import { describe, expect, it } from 'vitest';
import { GET as getLlmsTxt } from '@/app/llms.txt/route';
import { GET as getToolsJson } from '@/app/tools.json/route';
import { categories } from '@/content/categories';
import { allTools, primaryToolsInCategory, presetToolsInCategory } from './registry';
import { buildToolsCatalog, TOOLS_CATALOG_VERSION } from './tools-catalog';

describe('tools.json catalog', () => {
  const catalog = buildToolsCatalog();

  it('counts every tool and preset accurately across the site and per category', () => {
    expect(catalog.version).toBe(TOOLS_CATALOG_VERSION);
    expect(catalog.site.offline).toBe(true);
    expect(catalog.site.uploads).toBe(false);
    expect(catalog.site.license).toBe('MIT');

    expect(catalog.tools).toHaveLength(allTools.length);
    expect(catalog.toolCount).toBe(allTools.length);
    expect(catalog.primaryToolCount + catalog.shortcutCount).toBe(catalog.toolCount);

    expect(catalog.categories).toHaveLength(categories.length);
    let totalPrimary = 0;
    let totalShortcuts = 0;
    for (const category of catalog.categories) {
      const primary = primaryToolsInCategory(category.id);
      const shortcuts = presetToolsInCategory(category.id);
      expect(category.primaryToolCount, category.id).toBe(primary.length);
      expect(category.shortcutCount, category.id).toBe(shortcuts.length);
      expect(category.toolCount, category.id).toBe(primary.length + shortcuts.length);
      expect(category.groups.flatMap((g) => g.tools).length, category.id).toBe(primary.length);
      totalPrimary += category.primaryToolCount;
      totalShortcuts += category.shortcutCount;
    }
    expect(totalPrimary).toBe(catalog.primaryToolCount);
    expect(totalShortcuts).toBe(catalog.shortcutCount);
  });

  it('assigns a task group to every primary tool and presetOf to every shortcut', () => {
    const byId = new Map(catalog.tools.map((tool) => [tool.id, tool]));
    for (const tool of catalog.tools) {
      expect(tool.url.endsWith(`/${tool.id}/`), tool.id).toBe(true);
      if (tool.presetOf) {
        expect(tool.group, `${tool.id} preset has no task group`).toBeUndefined();
        expect(byId.has(tool.presetOf), `${tool.id} host exists`).toBe(true);
      } else {
        expect(tool.group, `${tool.id} primary tool has a task group`).toBeTruthy();
      }
    }
  });

  it('exposes file accepts, produces and flags for representative tools', () => {
    const byId = new Map(catalog.tools.map((tool) => [tool.id, tool]));

    const mergePdf = byId.get('pdf/merge-pdf');
    expect(mergePdf).toBeDefined();
    expect(mergePdf?.presetOf).toBeUndefined();
    expect(mergePdf?.group).toBe('organize');
    expect(mergePdf?.accepts?.kinds).toContain('application/pdf');
    expect(mergePdf?.produces?.kinds).toContain('application/pdf');

    const heic = byId.get('image/heic-to-jpg');
    expect(heic?.presetOf).toBe('image/image-converter');
    expect(heic?.accepts?.kinds).toContain('image/heic');

    const videoMerger = byId.get('media/video-merger');
    expect(videoMerger).toBeDefined();
    expect(videoMerger?.flags).toContain('needsWorker');
  });

  it('serves JSON from /tools.json and links it from /llms.txt', async () => {
    const jsonRes = getToolsJson();
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('content-type')).toMatch(/application\/json/);
    const body = (await jsonRes.json()) as { toolCount: number };
    expect(body.toolCount).toBe(allTools.length);

    const llmsRes = getLlmsTxt();
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.headers.get('content-type')).toMatch(/text\/plain/);
    const text = await llmsRes.text();
    expect(text).toContain('/tools.json');
    expect(text).toContain('shortcut');
    expect(text).toContain('/pdf/pdf-editor/');
    expect(text).toContain('/pdf/compare-pdfs/');
    expect(text).toContain('/image/image-to-svg-tracer/');
    expect(text).toContain('/media/video-merger/');
  });
});
