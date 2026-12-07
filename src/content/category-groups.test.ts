import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS, type CategoryId } from '@/content/categories';
import { toolId } from '@/lib/tool';
import {
  allTools,
  getTool,
  presetToolsInCategory,
  primaryToolsInCategory,
  toolsInCategory,
} from '@/site/registry';
import { categoryGroups, groupTools, MORE_TOOLS_GROUP } from './category-groups';

/*
 * The task groups of the category pages, held against the registry. A new tool shows up under
 * "More tools" until it is given a group in category-groups.ts; the first test below is what
 * says so.
 */

/** Anchors a category page already uses for something else. */
const RESERVED_IDS = ['main', 'presets', 'other-categories', MORE_TOOLS_GROUP.id];

/** Every slug a category's groups name, in order, repeats included. */
function listed(category: CategoryId): string[] {
  return categoryGroups[category].flatMap((group) => group.tools);
}

describe('category task groups', () => {
  it('give every tool of its own exactly one group, in every category', () => {
    const report: string[] = [];
    for (const category of CATEGORY_IDS) {
      const slugs = listed(category);
      for (const tool of primaryToolsInCategory(category)) {
        const count = slugs.filter((slug) => slug === tool.slug).length;
        if (count === 0) report.push(`${toolId(tool)} is in no group: add it to one`);
        if (count > 1) report.push(`${toolId(tool)} is listed ${count} times`);
      }
    }
    expect(report, report.join('\n')).toEqual([]);
  });

  it('list each slug once across a whole category', () => {
    for (const category of CATEGORY_IDS) {
      const slugs = listed(category);
      const repeated = slugs.filter((slug, index) => slugs.indexOf(slug) !== index);
      expect(repeated, category).toEqual([]);
    }
  });

  it('name only tools that exist in that category', () => {
    const report: string[] = [];
    for (const category of CATEGORY_IDS) {
      for (const slug of listed(category)) {
        if (!getTool(category, slug)) report.push(`${category}/${slug} does not exist`);
      }
    }
    expect(report, report.join('\n')).toEqual([]);
  });

  it('never place a preset in a group: presets are shown under the tool they open', () => {
    const report: string[] = [];
    for (const category of CATEGORY_IDS) {
      const presets = new Set(presetToolsInCategory(category).map((tool) => tool.slug));
      for (const slug of listed(category)) {
        if (presets.has(slug)) report.push(`${category}/${slug} is a preset`);
      }
    }
    expect(report, report.join('\n')).toEqual([]);
  });

  it('cover all twelve categories with three to six groups each', () => {
    expect(Object.keys(categoryGroups).sort()).toEqual([...CATEGORY_IDS].sort());
    for (const category of CATEGORY_IDS) {
      const count = categoryGroups[category].length;
      expect(count, category).toBeGreaterThanOrEqual(3);
      expect(count, category).toBeLessThanOrEqual(6);
    }
  });

  it('give every group a URL-safe id that is unique on its page and not reserved', () => {
    for (const category of CATEGORY_IDS) {
      const ids = categoryGroups[category].map((group) => group.id);
      expect(new Set(ids).size, `${category}: ${ids.join(', ')}`).toBe(ids.length);
      for (const id of ids) {
        expect(id, `${category}#${id}`).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
        expect(RESERVED_IDS, `${category}#${id}`).not.toContain(id);
        // The section's heading takes `<id>-heading`, which must not be another group's anchor.
        expect(ids, `${category}#${id}`).not.toContain(`${id}-heading`);
      }
    }
  });

  it('give every group a label and at least two tools', () => {
    for (const category of CATEGORY_IDS) {
      const labels = categoryGroups[category].map((group) => group.label);
      expect(new Set(labels).size, `${category}: ${labels.join(', ')}`).toBe(labels.length);
      for (const group of categoryGroups[category]) {
        const where = `${category}#${group.id}`;
        expect(group.label.trim(), where).not.toBe('');
        expect(group.label, where).toBe(group.label.trim());
        // Short enough for one line of the jump bar on a phone.
        expect(group.label.length, where).toBeLessThanOrEqual(34);
        expect(group.tools.length, where).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('groupTools', () => {
  it('returns every tool of its own exactly once, and no preset, with no fallback group', () => {
    let total = 0;
    for (const category of CATEGORY_IDS) {
      const primary = primaryToolsInCategory(category);
      const groups = groupTools(category, primary);
      const shown = groups.flatMap((group) => group.tools.map(toolId));
      expect(shown.toSorted(), category).toEqual(primary.map(toolId).toSorted());
      expect(
        groups.map((group) => group.id),
        category,
      ).toEqual(categoryGroups[category].map((group) => group.id));
      expect(groups.flatMap((group) => group.tools).filter((tool) => tool.preset)).toEqual([]);
      total += shown.length;
    }
    expect(total).toBe(allTools.filter((tool) => !tool.preset).length);
  });

  it('keeps the curated order inside a group', () => {
    const [first] = groupTools('pdf', primaryToolsInCategory('pdf'));
    expect(first?.tools.map((tool) => tool.slug)).toEqual(categoryGroups.pdf[0]?.tools);
  });

  it('puts a tool no group names yet in a last "More tools" group, in the order given', () => {
    const tools = [
      { slug: 'zebra-pdf' },
      { slug: 'split-pdf' },
      { slug: 'aardvark-pdf' },
      { slug: 'merge-pdf' },
    ];
    const groups = groupTools('pdf', tools);
    expect(groups).toEqual([
      {
        id: 'organize',
        label: 'Merge, split & organize',
        tools: [{ slug: 'merge-pdf' }, { slug: 'split-pdf' }],
      },
      {
        id: MORE_TOOLS_GROUP.id,
        label: MORE_TOOLS_GROUP.label,
        tools: [{ slug: 'zebra-pdf' }, { slug: 'aardvark-pdf' }],
      },
    ]);
  });

  it('drops a group that has no tools, and returns nothing for no tools', () => {
    expect(groupTools('image', [{ slug: 'image-resizer' }]).map((group) => group.id)).toEqual([
      'resize',
    ]);
    expect(groupTools('image', [])).toEqual([]);
  });

  it('sends a preset it is handed to "More tools" rather than hiding it', () => {
    const everything = toolsInCategory('image');
    const groups = groupTools('image', everything);
    const more = groups.at(-1);
    expect(more?.id).toBe(MORE_TOOLS_GROUP.id);
    expect(more?.tools.map(toolId).toSorted()).toEqual(
      presetToolsInCategory('image').map(toolId).toSorted(),
    );
  });
});
