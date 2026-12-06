// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  docxParts,
  heading,
  hostileDocx as hostileFixture,
  DISGUISED_TARGETS,
  makeDocx,
  outsideDocx,
  pageBreak,
  paragraph,
  restyleDocx,
  scriptsDocx,
} from './fixtures';
import { unpackDocx } from './logic';
import { fields, type Options } from './options';
import { neutralise, renderDocx } from './render';

const HOSTILE = {
  title: 'Quarterly report',
  before: 'Plain text before the links.',
  web: 'Visit the project page',
  script: 'Click for a surprise',
  file: 'Open the share',
  end: 'The end.',
  scriptTarget: 'javascript:window.docxRan=true',
};
const SCRIPTS = [
  { text: 'Résumé — naïve café' },
  { text: 'Grüße aus Zürich, 東京 und 🎉 emoji.' },
  { text: 'שלום עולם', rtl: true },
  { text: 'مرحبا بالعالم', rtl: true },
];
const unicodeDocx = () => scriptsDocx(SCRIPTS, 'Second page.');
const hostileDocx = () => hostileFixture(HOSTILE);

const OPTIONS: Options = { pageBreaks: 'saved', headersFooters: true, notes: true, zoom: 'fit' };
const LABELS = { reading: 'reading', layingOut: 'laying out', failed: 'failed' };

async function render(file: Uint8Array, options: Options = OPTIONS) {
  const { bytes } = await unpackDocx(file, 'test.docx');
  const steps: string[] = [];
  const result = await renderDocx(bytes, options, {
    labels: LABELS,
    progress: (label) => steps.push(label),
  });
  const holder = document.createElement('div');
  holder.append(...result.nodes);
  return { ...result, holder, steps };
}

/** Shapes measure themselves a frame later; jsdom draws nothing to measure. */
function measureShapes() {
  const prototype = SVGElement.prototype as unknown as { getBBox: () => DOMRect };
  prototype.getBBox = () => ({ x: 0, y: 0, width: 1, height: 1 }) as DOMRect;
}

/** Every address-like value in the rendered tree. */
function addresses(root: Element): string[] {
  const found: string[] = [];
  for (const element of root.querySelectorAll('*')) {
    for (const attribute of element.attributes) {
      if (/href|src|style/i.test(attribute.name)) found.push(attribute.value);
    }
  }
  for (const style of root.querySelectorAll('style')) found.push(style.textContent ?? '');
  return found;
}

describe('renderDocx', () => {
  it('lays out a plain document as pages and reports progress', async () => {
    const file = makeDocx({
      body: [heading('Minutes'), paragraph('First page.'), pageBreak(), paragraph('Second.')].join(
        '',
      ),
    });
    const { holder, report, steps } = await render(file);
    expect(holder.textContent).toContain('Minutes');
    expect(holder.textContent).toContain('Second.');
    expect(report.pages).toBe(2);
    expect(steps).toEqual(['reading', 'laying out']);
    const page = holder.querySelector<HTMLElement>('section.docx');
    expect(page?.style.width).toBe('595.3pt');
  });

  it('shows Unicode and right-to-left text', async () => {
    const { holder } = await render(unicodeDocx());
    const text = holder.textContent ?? '';
    for (const piece of ['Résumé — naïve café', '東京', '🎉', 'שלום עולם', 'مرحبا بالعالم']) {
      expect(text).toContain(piece);
    }
  });

  it('neutralises links and loads nothing from outside the file', async () => {
    const { holder, report } = await render(hostileDocx());
    const links = [...holder.querySelectorAll('a')];
    const web = links.find((link) => link.textContent === 'Visit the project page');
    expect(web?.getAttribute('href')).toBe('https://example.org/project?q=1');
    expect(web?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(web?.getAttribute('target')).toBe('_blank');
    for (const name of ['Click for a surprise', 'Open the share']) {
      const link = links.find((candidate) => candidate.textContent === name);
      expect(link, name).toBeDefined();
      expect(link?.hasAttribute('href'), name).toBe(false);
    }
    expect(report).toMatchObject({ webLinks: 1, blockedLinks: 2, remote: 2, altChunks: 1 });
    expect(holder.querySelector('iframe, script')).toBeNull();
    for (const value of addresses(holder)) {
      expect(value).not.toMatch(/tracker\.invalid|javascript:|file:/i);
    }
    // The linked picture becomes a blank data: picture, never "null" or a web address.
    expect(holder.querySelectorAll('img')).toHaveLength(1);
    for (const image of holder.querySelectorAll('img')) {
      expect(image.getAttribute('src')).toMatch(/^data:image\//);
    }
    expect(holder.textContent).toContain('The end.');
  });

  it('follows the options', async () => {
    const file = makeDocx({ body: [paragraph('One'), pageBreak(), paragraph('Two')].join('') });
    const { report } = await render(file, { ...OPTIONS, pageBreaks: 'manual', notes: false });
    expect(report.pages).toBe(2);
  });

  it('says in words when the renderer cannot lay a document out', async () => {
    const parts = docxParts({ body: '' });
    parts['word/document.xml'] = strToU8(
      '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
    );
    const { bytes } = await unpackDocx(zipSync(parts), 'odd.docx');
    const running = renderDocx(bytes, OPTIONS, {
      labels: { ...LABELS, failed: 'odd.docx failed' },
    });
    await expect(running).rejects.toMatchObject({ name: 'ToolError', message: 'odd.docx failed' });
  });

  it('stops when cancelled', async () => {
    const { bytes } = await unpackDocx(unicodeDocx(), 'x.docx');
    const controller = new AbortController();
    const running = renderDocx(bytes, OPTIONS, {
      labels: LABELS,
      signal: controller.signal,
      progress: () => controller.abort(),
    });
    await expect(running).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('a document that points outside itself everywhere it can', () => {
  const OUTSIDE = {
    field: 'Simple field',
    cached: 'Cached result',
    links: DISGUISED_TARGETS.map((_, index) => `Disguised ${index}`),
    end: 'Last line.',
  };

  it('keeps its text and loads, runs and links to nothing outside the file', async () => {
    measureShapes();
    const { holder, report } = await render(outsideDocx(OUTSIDE));
    expect(holder.textContent).toContain('Cached result');
    expect(holder.textContent).toContain('Last line.');
    for (const words of OUTSIDE.links) {
      const link = [...holder.querySelectorAll('a')].find((a) => a.textContent === words);
      expect(link, words).toBeDefined();
      expect(link?.hasAttribute('href'), words).toBe(false);
    }
    expect(report.webLinks).toBe(0);
    expect(report.blockedLinks).toBe(DISGUISED_TARGETS.length);
    expect(report.remote).toBe(4);
    expect(holder.querySelector('script, iframe, object, embed, foreignObject')).toBeNull();
    for (const value of addresses(holder)) {
      expect(value).not.toMatch(/tracker\.invalid|javascript|vbscript|data:text/i);
    }
    for (const element of holder.querySelectorAll('*')) {
      for (const attribute of element.attributes) {
        expect(attribute.name, element.localName).not.toMatch(/^on/i);
        if (/href$|^src$/i.test(attribute.name)) {
          expect(attribute.value).toMatch(/^(?:data:image\/|#docx-)/);
        }
      }
    }
    // A size past what a browser can lay out (Firefox loses the rest of the page) is dropped.
    for (const element of holder.querySelectorAll<HTMLElement>('[style]')) {
      for (const number of element.getAttribute('style')?.match(/-?[\d.]+(?:e[+-]?\d+)?/gi) ?? []) {
        expect(Math.abs(Number(number)), element.getAttribute('style') ?? '').toBeLessThan(100_000);
      }
    }
    // The picture of absurd size is still a data: picture; its size stays a number.
    for (const image of holder.querySelectorAll('img')) {
      expect(image.getAttribute('src')).toMatch(/^data:image\//);
    }
  });
});

describe('a document that tries to restyle the page', () => {
  const RESTYLE = {
    styled: 'Styled paragraph',
    jump: 'Jump to the bookmark',
    pageFont: 'GeistSans',
  };

  /** Every style rule in the page's sheets, inside @media too, without pseudo-elements. */
  function selectors(): string[] {
    const found: string[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule)
          found.push(rule.selectorText.replace(/::?(?:before|after)/g, ''));
        else if (rule instanceof CSSMediaRule) walk(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules);
    return found;
  }

  it('keeps every rule of its styles inside its own pages', async () => {
    measureShapes();
    const { holder } = await render(restyleDocx(RESTYLE));
    const outside = document.createElement('header');
    outside.innerHTML = '<p class="docx docx_font"><a href="#x"><span>site</span></a></p>';
    const view = document.createElement('div');
    view.setAttribute('data-docx-view', '');
    view.append(holder);
    document.body.append(outside, view);
    try {
      expect(holder.textContent).toContain('Styled paragraph');
      const rules = selectors();
      expect(rules.length).toBeGreaterThan(5);
      const site = [
        document.documentElement,
        document.body,
        outside,
        ...outside.querySelectorAll('*'),
      ];
      for (const selector of rules) {
        for (const element of site) expect(element.matches(selector), selector).toBe(false);
      }
      expect(holder.querySelector('.docx-wrapper')?.matches(rules.join(', '))).toBe(true);
    } finally {
      outside.remove();
      view.remove();
    }
  });

  it('gives its bookmarks ids of their own, which cannot clash with the page or its address', async () => {
    measureShapes();
    const { holder } = await render(restyleDocx(RESTYLE));
    const link = [...holder.querySelectorAll('a')].find((a) => a.textContent === RESTYLE.jump);
    const ids = [...holder.querySelectorAll('[id]')].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id).toMatch(/^docx-/);
    expect(link?.getAttribute('href')).toBe(`#${ids[0]}`);
    // A jump inside the document never reads as the tool's own options in the address.
    const keys = [...new URLSearchParams(link?.getAttribute('href')?.slice(1)).keys()];
    for (const key of keys) expect(Object.keys(fields)).not.toContain(key);
  });

  it('drops an embedded font that claims a family the page itself uses', async () => {
    document.body.style.fontFamily = 'GeistSans, "GeistSans Fallback", sans-serif';
    try {
      const { holder } = await render(restyleDocx(RESTYLE));
      const css = [...holder.querySelectorAll('style')].map((style) => style.textContent).join('');
      expect(css).toMatch(/@font-face\s*\{[^}]*Own Font/);
      expect(css).not.toMatch(/@font-face\s*\{[^}]*GeistSans/i);
    } finally {
      document.body.style.removeProperty('font-family');
    }
  });
});

describe('neutralise', () => {
  function clean(html: string) {
    const root = document.createElement('div');
    root.innerHTML = html;
    const report = neutralise(root);
    return { root, report };
  }

  it('removes handlers, script and frames', () => {
    const { root } = clean(
      '<p onclick="x()" onmouseover="y()">t</p><script>x()</script><iframe srcdoc="<b>"></iframe><object data="x"></object><form action="https://a.invalid"><input></form>',
    );
    expect(root.innerHTML).toBe('<p>t</p>');
  });

  it('keeps only data: pictures', () => {
    const { root } = clean(
      '<img src="data:image/png;base64,AA"><img src="null"><img src="https://t.invalid/x.png" srcset="https://t.invalid/y.png 2x"><img src="blob:https://site/x">',
    );
    const sources = [...root.querySelectorAll('img')].map((image) => image.getAttribute('src'));
    expect(sources).toEqual(['data:image/png;base64,AA', null, null, null]);
    expect(root.querySelector('[srcset]')).toBeNull();
  });

  it('cleans styles in attributes and style elements', () => {
    const { root, report } = clean(
      '<p style="color: red; background: url(https://t.invalid/x)">a</p><span style="background:\\75 rl(https://t.invalid/y)">b</span><style>@import "https://t.invalid/a.css"; p { color: blue }</style><style>.x{background:image-set("y.png" 1x)}</style>',
    );
    expect(root.querySelector('p')?.getAttribute('style')).toBe('color: red; background: none');
    expect(root.querySelector('span')?.hasAttribute('style')).toBe(false);
    const styles = [...root.querySelectorAll('style')].map((style) => style.textContent);
    expect(styles).toEqual(['[data-docx-view] p { color: blue; }\n']);
    expect(report.removedStyles).toBe(4);
  });

  it('cleans SVG references', () => {
    const { root } = clean(
      '<svg><image href="https://t.invalid/a.png"></image><image xlink:href="data:image/png;base64,AA"></image><use href="https://t.invalid/s.svg#a"></use><use href="#local"></use><rect fill="url(https://t.invalid/f.svg#g)" stroke="url(#ok)"></rect><animate attributeName="href" to="javascript:x()"></animate></svg>',
    );
    const svg = root.querySelector('svg')!;
    const images = svg.querySelectorAll('image');
    expect(images[0]?.hasAttribute('href')).toBe(false);
    expect(images[1]?.getAttribute('xlink:href')).toBe('data:image/png;base64,AA');
    const uses = svg.querySelectorAll('use');
    expect(uses[0]?.hasAttribute('href')).toBe(false);
    expect(uses[1]?.getAttribute('href')).toBe('#docx-local');
    const rect = svg.querySelector('rect')!;
    expect(rect.hasAttribute('fill')).toBe(false);
    expect(rect.getAttribute('stroke')).toBe('url(#ok)');
    expect(svg.querySelector('animate')).toBeNull();
  });

  it('counts links by what they become', () => {
    const { root, report } = clean(
      '<a href="https://example.org">w</a><a href="mailto:a@example.org">m</a><a href="#bm">j</a><a href="javascript:x()" target="_self">s</a><a>none</a>',
    );
    expect(report).toMatchObject({ webLinks: 2, blockedLinks: 1 });
    const [web, mail, jump, script] = root.querySelectorAll('a');
    expect(web?.getAttribute('title')).toBe('https://example.org/');
    expect(mail?.getAttribute('target')).toBe('_blank');
    expect(jump?.getAttribute('href')).toBe('#docx-bm');
    expect(script?.hasAttribute('href')).toBe(false);
    expect(script?.hasAttribute('target')).toBe(false);
  });
});
