// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import postcss, { type AtRule, type Declaration, type Rule } from 'postcss';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { motionAllowed } from './motion';
import { moves, readyToMove } from './motion-moves';
import { DURATION, EASING, fadeAway, playFrom, slideBy, slideThumb } from './motion-flip';
import { pageMove, scrollBehavior } from './motion-nav';

/*
 * The motion system is a set of promises: a few times and curves, nothing but
 * transform and opacity, leaving quicker than arriving, and all of it off for
 * anyone who asks. This file holds the stylesheet and every component to those
 * promises by reading them, so a rule cannot be broken by accident on a branch
 * that never opens docs/SHELLS.md.
 */

const SRC = path.resolve(import.meta.dirname, '..');
const css = readFileSync(path.join(SRC, 'app', 'globals.css'), 'utf8');
const sheet = postcss.parse(css);

function rootTokens(): Map<string, string> {
  const tokens = new Map<string, string>();
  sheet.walkRules(':root', (rule) => {
    rule.walkDecls(/^--motion-/, (declaration) => {
      tokens.set(declaration.prop, declaration.value);
    });
  });
  return tokens;
}

function themeAnimations(): Map<string, string> {
  const animations = new Map<string, string>();
  sheet.walkAtRules('theme', (theme) => {
    theme.walkDecls(/^--animate-/, (declaration) => {
      animations.set(declaration.prop.replace('--animate-', ''), declaration.value);
    });
  });
  return animations;
}

function keyframes(): Map<string, Set<string>> {
  const frames = new Map<string, Set<string>>();
  sheet.walkAtRules('keyframes', (rule) => {
    const properties = new Set<string>();
    rule.walkDecls((declaration) => {
      properties.add(declaration.prop);
    });
    frames.set(rule.params, properties);
  });
  return frames;
}

const milliseconds = (value: string | undefined) => Number(value?.replace('ms', ''));

/** What may be animated: it never asks the browser to lay the page out again. */
const CHEAP = new Set([
  'opacity',
  'transform',
  'translate',
  'scale',
  'rotate',
  'clip-path',
  'filter',
  'stroke-dashoffset',
]);
/** What may be transitioned: the same, and colours, which only repaint. */
const TRANSITIONABLE = new Set([
  ...CHEAP,
  'color',
  'background-color',
  'border-color',
  'box-shadow',
]);
/** The loops, each of which shows work in progress. Nothing else may repeat. */
const LOOPS = new Set(['progress']);
const LEAVING = new Set(['fade-out', 'pop-out', 'sink']);
const MARKS = new Set(['highlight']);

describe('the motion tokens', () => {
  const tokens = rootTokens();

  it('are the same figures in the stylesheet and in the script', () => {
    for (const [name, value] of Object.entries(DURATION)) {
      expect(milliseconds(tokens.get(`--motion-${name}`)), name).toBe(value);
    }
    for (const [name, value] of Object.entries(EASING)) {
      expect(tokens.get(`--motion-${name}`), name).toBe(value);
    }
  });

  it('keep to the scale: feedback under 100 ms, nothing on the path of a job over 300 ms', () => {
    expect(DURATION.instant).toBeLessThan(100);
    expect(DURATION.quick).toBeLessThan(DURATION.short);
    expect(DURATION.short).toBeGreaterThanOrEqual(150);
    expect(DURATION.short).toBeLessThanOrEqual(200);
    expect(DURATION.long).toBeGreaterThan(DURATION.short);
    expect(DURATION.long).toBeLessThanOrEqual(300);
  });

  it('never overshoot: no curve leaves the range it travels', () => {
    for (const [name, curve] of Object.entries(EASING)) {
      const points = curve.match(/-?[\d.]+/g)?.map(Number) ?? [];
      expect(points, name).toHaveLength(4);
      // The second and fourth figures are the heights of the two handles.
      expect(points[1], name).toBeGreaterThanOrEqual(0);
      expect(points[1], name).toBeLessThanOrEqual(1);
      expect(points[3], name).toBeGreaterThanOrEqual(0);
      expect(points[3], name).toBeLessThanOrEqual(1);
    }
  });
});

describe('the animations in the stylesheet', () => {
  const animations = themeAnimations();
  const frames = keyframes();

  it('exist', () => {
    expect([...animations.keys()].sort()).toEqual(
      [
        'answer',
        'draw',
        'fade',
        'fade-out',
        'highlight',
        'pop-in',
        'pop-out',
        'progress',
        'rise',
        'row',
        'row-in',
        'sheet',
        'sink',
        'star',
      ].sort(),
    );
  });

  it('animate only what is cheap to animate, never layout', () => {
    expect(frames.size).toBeGreaterThan(0);
    for (const [name, properties] of frames) {
      for (const property of properties) {
        expect(CHEAP.has(property), `@keyframes ${name} animates ${property}`).toBe(true);
      }
    }
  });

  it('take their time and curve from the tokens, and run once', () => {
    for (const [name, value] of animations) {
      const [keyframe] = value.split(' ');
      expect(frames.has(keyframe ?? ''), `${name} uses @keyframes ${keyframe}`).toBe(true);
      if (LOOPS.has(name)) {
        expect(value, name).toContain('infinite');
        continue;
      }
      expect(value, `${name} repeats`).not.toMatch(/infinite|\b\d+\s*$/);
      expect(value, `${name} has a time of its own`).not.toMatch(/\d(ms|s)\b/);
      expect(value, name).toMatch(/var\(--motion-(quick|short|long|linger)\)/);
      expect(value, name).toMatch(/var\(--motion-(enter|exit|move)\)/);
    }
  });

  it('leave more quickly than they arrive', () => {
    for (const [name, value] of animations) {
      if (LOOPS.has(name) || MARKS.has(name)) continue;
      if (LEAVING.has(name)) {
        expect(value, name).toContain('var(--motion-quick)');
        expect(value, name).toContain('var(--motion-exit)');
        // Holds its last frame until the element is removed.
        expect(value, name).toMatch(/\bboth$/);
      } else {
        expect(value, name).toMatch(/var\(--motion-(short|long)\)/);
        // Ends in the element's own style and keeps nothing afterwards.
        expect(value, name).not.toMatch(/\b(both|forwards)\b/);
      }
    }
  });

  it('keep the long fade for marks that nothing waits for', () => {
    for (const [name, value] of animations) {
      expect(value.includes('--motion-linger'), name).toBe(MARKS.has(name));
    }
  });

  it('transition only colours, opacity and transform', () => {
    const seen: string[] = [];
    sheet.walkDecls('transition-property', (declaration) => {
      for (const property of declaration.value.split(',').map((part) => part.trim())) {
        seen.push(property);
        expect(TRANSITIONABLE.has(property), `transition-property: ${property}`).toBe(true);
      }
    });
    sheet.walkDecls('transition', (declaration) => {
      const [property] = declaration.value.split(' ');
      seen.push(property ?? '');
      expect(TRANSITIONABLE.has(property ?? ''), `transition: ${declaration.value}`).toBe(true);
    });
    expect(seen).toContain('transform');
  });

  it('time every transition from a token', () => {
    sheet.walkDecls(/^transition(-duration)?$/, (declaration) => {
      // The rules that turn motion off are the one place a bare figure belongs.
      if (declaration.important) return;
      expect(declaration.value, declaration.toString()).toMatch(/var\(--motion-/);
    });
  });
});

describe('reduced motion', () => {
  const OFF = [
    'animation-duration',
    'animation-delay',
    'animation-iteration-count',
    'transition-duration',
    'transition-delay',
    'scroll-behavior',
  ];

  function declarations(rule: Rule): Map<string, Declaration> {
    const found = new Map<string, Declaration>();
    rule.walkDecls((declaration) => {
      found.set(declaration.prop, declaration);
    });
    return found;
  }

  function media(): AtRule[] {
    const rules: AtRule[] = [];
    sheet.walkAtRules('media', (rule) => {
      if (rule.params.includes('prefers-reduced-motion: reduce')) rules.push(rule);
    });
    return rules;
  }

  function expectOff(rule: Rule | undefined, what: string, properties = OFF) {
    expect(rule, what).toBeDefined();
    if (!rule) return;
    const found = declarations(rule);
    for (const property of properties) {
      const declaration = found.get(property);
      expect(declaration, `${what}: ${property}`).toBeDefined();
      expect(declaration?.important, `${what}: ${property} wins over everything`).toBe(true);
    }
    expect(milliseconds(found.get('animation-duration')?.value), what).toBeLessThan(1);
  }

  it('turns everything off for the system preference', () => {
    const rules: Rule[] = [];
    for (const block of media()) block.walkRules((rule) => void rules.push(rule));
    const everything = rules.find((rule) => rule.selectors.includes('*'));
    expectOff(everything, 'the system preference');
    for (const part of ['*', '::before', '::after', '::backdrop']) {
      expect(everything?.selectors, part).toContain(part);
    }
  });

  it('turns everything off for the switch in Settings', () => {
    let everything: Rule | undefined;
    sheet.walkRules((rule) => {
      if (rule.selectors.includes("[data-motion='reduce'] *")) everything = rule;
    });
    expectOff(everything, 'the Settings switch');
    for (const part of ['*', '::before', '::after', '::backdrop']) {
      expect(everything?.selectors, part).toContain(`[data-motion='reduce'] ${part}`);
    }
  });

  it('covers the page-to-page move, which ordinary selectors do not reach', () => {
    const parts = ['group', 'old', 'new'];
    const system: Rule[] = [];
    for (const block of media()) block.walkRules((rule) => void system.push(rule));
    const inMedia = system.find((rule) => rule.selector.includes('::view-transition-group(*)'));
    expectOff(inMedia, 'view transitions, system preference', [
      'animation-duration',
      'animation-delay',
    ]);
    let bySwitch: Rule | undefined;
    sheet.walkRules((rule) => {
      if (rule.selector.includes("[data-motion='reduce']::view-transition-group(*)")) {
        bySwitch = rule;
      }
    });
    expectOff(bySwitch, 'view transitions, Settings switch', [
      'animation-duration',
      'animation-delay',
    ]);
    for (const part of parts) {
      expect(inMedia?.selector).toContain(`::view-transition-${part}(*)`);
      expect(bySwitch?.selector).toContain(`[data-motion='reduce']::view-transition-${part}(*)`);
    }
  });

  it('gives every loop a still form, under both', () => {
    // A loop cut to one instant run would be left looking broken. Each class
    // that runs a loop from the stylesheet says what it is when still.
    const looping: string[] = [];
    sheet.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && (rule.parent as AtRule).name === 'media') return;
      if (rule.selector.includes('data-motion')) return;
      rule.walkDecls('animation', (declaration) => {
        for (const loop of LOOPS) {
          if (declaration.value.includes(`--animate-${loop}`)) looping.push(rule.selector);
        }
      });
    });
    expect(looping).toEqual(['.progress-run']);
    for (const selector of looping) {
      const system: Rule[] = [];
      for (const block of media()) block.walkRules(selector, (rule) => void system.push(rule));
      expect(system, `${selector} under the system preference`).toHaveLength(1);
      expect(declarations(system[0]!).get('animation')?.value).toBe('none');
      let bySwitch: Rule | undefined;
      sheet.walkRules(`[data-motion='reduce'] ${selector}`, (rule) => {
        bySwitch = rule;
      });
      expect(bySwitch, `${selector} under the Settings switch`).toBeDefined();
      expect(declarations(bySwitch!).get('animation')?.value).toBe('none');
    }
  });
});

/* ------------------------------------------------------------------------ */
/* The components                                                            */
/* ------------------------------------------------------------------------ */

function sources(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'generated') files.push(...sources(full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|e2e)\.tsx?$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');
const all = sources(SRC).map((file) => ({
  file: relative(file),
  text: readFileSync(file, 'utf8'),
}));
/** Shared code: everything but the tools, whose motion comes from the kit. */
const platform = all.filter(({ file }) => !file.startsWith('tools/'));

/** Every class-like word in a file: enough to find a utility wherever it is written. */
function words(text: string): string[] {
  const found = text.match(/[\w:[\]().,%/&>~+*=#'-]+/g) ?? [];
  // A class at the end of a quoted string carries the quote and the comma after it.
  return found.map((word) => word.replace(/^[',]+|[',]+$/g, ''));
}

const LAYOUT =
  /(^|[,[_])(all|width|height|size|top|right|bottom|left|inset|margin|padding|gap|flex|grid|font-size|line-height|max-height|max-width|min-height|min-width)([,\]_]|$)/;

describe('the components', () => {
  it('are found', () => {
    expect(all.length).toBeGreaterThan(500);
    expect(platform.length).toBeGreaterThan(60);
  });

  it('never transition layout, in a tool or anywhere else', () => {
    const offenders: string[] = [];
    for (const { file, text } of all) {
      for (const word of words(text)) {
        const utility = word.split(':').pop() ?? '';
        if (utility === 'transition-all') offenders.push(`${file}: ${word}`);
        const custom = /^transition-\[(.+)\]$/.exec(utility);
        if (custom && LAYOUT.test(`[${custom[1]}]`)) offenders.push(`${file}: ${word}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('time shared components from the tokens, not from figures of their own', () => {
    const offenders: string[] = [];
    for (const { file, text } of platform) {
      for (const word of words(text)) {
        const utility = word.split(':').pop() ?? '';
        if (/^(duration|delay)-(\d+|\[.*\])$/.test(utility)) offenders.push(`${file}: ${word}`);
        if (/^ease-(in|out|in-out|\[.*\])$/.test(utility)) offenders.push(`${file}: ${word}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('use only the animations the system defines', () => {
    // The framework's own two loops are allowed where something is loading.
    const known = new Set([...themeAnimations().keys(), 'spin', 'pulse']);
    const offenders: string[] = [];
    for (const { file, text } of platform) {
      for (const word of words(text)) {
        const name = /^animate-([a-z-]+)$/.exec(word.split(':').pop() ?? '')?.[1];
        if (name && !known.has(name)) offenders.push(`${file}: ${word}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('move things from script only through the motion module, which asks first', () => {
    const SCRIPTED: [RegExp, string][] = [
      [/\.animate\(/, 'element.animate'],
      [/startViewTransition/, 'startViewTransition'],
      [/behavior:\s*['"]smooth['"]/, 'smooth scrolling'],
      [/transitionTypes/, 'a page move'],
    ];
    const offenders: string[] = [];
    for (const { file, text } of platform) {
      if (file === 'lib/motion-flip.ts') continue;
      const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const [pattern, what] of SCRIPTED) {
        if (!pattern.test(code)) continue;
        if (what === 'element.animate') offenders.push(`${file}: calls ${what} itself`);
        else if (!/\b(motionAllowed|scrollBehavior|pageMove)\(/.test(code)) {
          offenders.push(`${file}: ${what} without asking motionAllowed()`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('start a view transition only for a page move', () => {
    const layout = platform.find(({ file }) => file === 'app/layout.tsx')?.text ?? '';
    expect(layout).toContain(
      `<ViewTransition default="none" update={{ [PAGE_MOVE]: PAGE_MOVE, default: 'none' }}>`,
    );
    // Every other boundary only takes part in a move that is already under
    // way and says so (a title carried from a card to its page): with any
    // other navigation, and with motion off, it does nothing.
    const others: string[] = [];
    for (const { file, text } of platform) {
      for (const [tag] of text.matchAll(/<ViewTransition\b[\s\S]*?\n?\s*>/g)) {
        if (file === 'app/layout.tsx') continue;
        others.push(file);
        expect(tag, file).toContain('default="none"');
        expect(tag, file).toMatch(
          /share=\{(TITLE_SHARE|\{ \[TITLE_MOVE\]: TITLE_MOVE, default: 'none' \})\}/,
        );
        expect(tag, file).not.toMatch(/\b(enter|exit|update)=/);
      }
    }
    expect(platform.find(({ file }) => file === 'site/ToolList.tsx')?.text).toContain(
      "const TITLE_SHARE = { [TITLE_MOVE]: TITLE_MOVE, default: 'none' };",
    );
    expect(others.sort()).toEqual(['site/ToolList.tsx', 'site/ToolPage.tsx']);
  });
});

/* ------------------------------------------------------------------------ */
/* The script                                                                */
/* ------------------------------------------------------------------------ */

function preference(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: reduce && query.includes('reduce'), media: query })),
  );
}

function animatable(box: { left: number; top: number; width: number; height: number }) {
  const element = document.createElement('div');
  const animation = { cancel: vi.fn(), finished: new Promise<void>(() => undefined) };
  const animate = vi.fn(() => animation);
  Object.assign(element, {
    animate,
    getBoundingClientRect: () => ({
      ...box,
      right: box.left + box.width,
      bottom: box.top + box.height,
    }),
  });
  document.body.append(element);
  return { element, animate, animation };
}

describe('motion from script', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.motion;
    document.body.replaceChildren();
  });

  it('is allowed unless the system or the Settings switch says otherwise', () => {
    preference(false);
    expect(motionAllowed()).toBe(true);
    expect(scrollBehavior()).toBe('smooth');
    document.documentElement.dataset.motion = 'reduce';
    expect(motionAllowed()).toBe(false);
    expect(scrollBehavior()).toBe('auto');
    delete document.documentElement.dataset.motion;
    preference(true);
    expect(motionAllowed()).toBe(false);
    expect(scrollBehavior()).toBe('auto');
  });

  it('marks a navigation as a page move only where motion is allowed, and notes a scrolled page', () => {
    preference(false);
    expect(pageMove()).toEqual({ transitionTypes: ['page-move'] });
    expect(document.documentElement.dataset.pageMove).toBe('fade');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 300 });
    pageMove();
    expect(document.documentElement.dataset.pageMove).toBe('cut');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    document.documentElement.dataset.motion = 'reduce';
    expect(pageMove()).toBeUndefined();
    delete document.documentElement.dataset.motion;
    preference(true);
    expect(pageMove()).toBeUndefined();
  });

  it('loads the moves only when one is likely, and never with motion off', async () => {
    document.documentElement.dataset.motion = 'reduce';
    expect(readyToMove()).toBeUndefined();
    await vi.dynamicImportSettled();
    expect(moves()).toBeNull();
    delete document.documentElement.dataset.motion;
    preference(false);
    const load = readyToMove();
    // Asking again is the same load, not a second one.
    expect(readyToMove()).toBe(load);
    await vi.dynamicImportSettled();
    expect(moves()?.slideBy).toBe(slideBy);
    // A caller that has to note where things are is handed the moves as they arrive.
    expect((await load)?.slideBy).toBe(slideBy);
  });

  it('carries the highlight of a set of choices from the old choice to the new', () => {
    preference(false);
    const group = document.createElement('div');
    const boxes = { day: { left: 0, width: 60 }, week: { left: 60, width: 90 } };
    const animate = vi.fn(() => ({ cancel: vi.fn(), finished: new Promise(() => undefined) }));
    for (const [value, box] of Object.entries(boxes)) {
      const choice = document.createElement('label');
      choice.dataset.choice = value;
      const thumb = document.createElement('span');
      thumb.dataset.thumb = '';
      const rect = () => ({ ...box, top: 0, height: 30 }) as DOMRect;
      choice.getBoundingClientRect = rect;
      thumb.getBoundingClientRect = rect;
      thumb.animate = animate as unknown as Element['animate'];
      choice.append(thumb);
      group.append(choice);
    }
    slideThumb(group, 'day', 'week');
    expect(animate).toHaveBeenCalledOnce();
    const [frames] = animate.mock.calls[0] as unknown as [Keyframe[]];
    // From the old choice's place and width, by transform alone, to its own.
    expect(frames[0]?.transform).toBe('translate(-60px, 0px) scale(0.6666666666666666, 1)');
    expect(frames[1]?.transform).toBe('none');
    // A choice that is not there moves nothing.
    slideThumb(group, 'month', 'week');
    expect(animate).toHaveBeenCalledOnce();
  });

  it('plays an element from where it was, with transform alone', () => {
    preference(false);
    const { element, animate } = animatable({ left: 100, top: 50, width: 80, height: 20 });
    const animation = playFrom(
      element,
      { left: 20, top: 50, width: 40, height: 20 },
      { resize: true },
    );
    expect(animation).not.toBeNull();
    const [frames, options] = animate.mock.calls[0] as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ];
    expect(frames[0]?.transform).toBe('translate(-80px, 0px) scale(0.5, 1)');
    expect(frames[1]?.transform).toBe('none');
    for (const frame of frames) {
      expect(Object.keys(frame).sort()).toEqual(['transform', 'transformOrigin']);
    }
    expect(options.duration).toBe(DURATION.short);
    expect(options.easing).toBe(EASING.move);
  });

  it('does nothing for something that has not moved', () => {
    preference(false);
    const { element, animate } = animatable({ left: 10, top: 10, width: 50, height: 20 });
    expect(playFrom(element, { left: 10, top: 10.2, width: 50, height: 20 })).toBeNull();
    expect(slideBy(element, 0, 0.3)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it('replaces a move still in flight instead of stacking a second one on it', () => {
    preference(false);
    const { element, animate, animation } = animatable({ left: 0, top: 0, width: 50, height: 20 });
    const measure = vi.spyOn(element, 'getBoundingClientRect');
    slideBy(element, 0, 40);
    // Starting from rest needs no layout reads at all.
    expect(measure).not.toHaveBeenCalled();
    slideBy(element, 0, -40);
    expect(measure).toHaveBeenCalledTimes(2);
    expect(animation.cancel).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledTimes(2);
    const [frames] = animate.mock.calls[1] as unknown as [Keyframe[]];
    expect(frames[0]?.transform).toBe('translate(0px, -40px)');
  });

  it('moves nothing when motion is off', () => {
    for (const off of ['system', 'switch']) {
      preference(off === 'system');
      if (off === 'switch') document.documentElement.dataset.motion = 'reduce';
      const { element, animate } = animatable({ left: 100, top: 50, width: 80, height: 20 });
      expect(playFrom(element, { left: 0, top: 0, width: 80, height: 20 })).toBeNull();
      expect(slideBy(element, 30, 30)).toBeNull();
      const children = document.body.children.length;
      fadeAway(element, { left: 0, top: 0, width: 80, height: 20 });
      expect(document.body.children.length, off).toBe(children);
      expect(animate, off).not.toHaveBeenCalled();
      delete document.documentElement.dataset.motion;
    }
  });

  it('fades a copy of what left, out of reach, and removes it', async () => {
    preference(false);
    const row = document.createElement('li');
    row.id = 'row-1';
    row.innerHTML = '<button id="inner">Remove</button>';
    let finish: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const animate = vi.fn(() => ({ finished }));
    // The copy is what gets animated, and jsdom has no animations of its own.
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
    fadeAway(row, { left: 12, top: 34, width: 200, height: 40 });
    const ghost = document.body.lastElementChild as HTMLElement;
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.hasAttribute('inert')).toBe(true);
    expect(ghost.id).toBe('');
    expect(ghost.querySelector('[id]')).toBeNull();
    expect(ghost.style.position).toBe('fixed');
    expect(ghost.style.left).toBe('12px');
    expect(ghost.style.top).toBe('34px');
    expect(ghost.style.pointerEvents).toBe('none');
    const [frames, options] = animate.mock.calls[0] as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ];
    expect(frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(options.duration).toBe(DURATION.quick);
    finish();
    await finished;
    await Promise.resolve();
    expect(ghost.isConnected).toBe(false);
    delete (Element.prototype as { animate?: unknown }).animate;
  });

  it('copies what was typed, leaves a chosen file alone, and never stops what called it', () => {
    // The palette holds a file picker beside its field. A picker's value cannot
    // be set: copying it threw, and the palette stayed open over the launcher.
    preference(false);
    const surface = document.createElement('div');
    const picker = document.createElement('input');
    picker.type = 'file';
    Object.defineProperty(picker, 'value', { get: () => 'C:\\fakepath\\photo.png' });
    const field = document.createElement('input');
    field.value = 'merge';
    surface.append(picker, field);
    const animate = vi.fn(() => ({ finished: new Promise<void>(() => undefined) }));
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
    const box = { left: 0, top: 0, width: 300, height: 200 };
    expect(() => fadeAway(surface, box, { shrink: true })).not.toThrow();
    const ghost = document.body.lastElementChild as HTMLElement;
    expect(ghost.hasAttribute('data-leaving')).toBe(true);
    expect(ghost.querySelector<HTMLInputElement>('input:not([type="file"])')?.value).toBe('merge');
    expect(ghost.querySelector<HTMLInputElement>('input[type="file"]')?.value).toBe('');
    ghost.remove();

    // And if the copy cannot be shown at all, it is dropped and nothing is thrown.
    animate.mockImplementation(() => {
      throw new Error('no animations here');
    });
    const children = document.body.children.length;
    expect(() => fadeAway(surface, box)).not.toThrow();
    expect(document.body.children.length).toBe(children);
    delete (Element.prototype as { animate?: unknown }).animate;
  });
});
