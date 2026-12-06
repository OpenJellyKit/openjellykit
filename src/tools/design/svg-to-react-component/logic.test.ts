import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  checkComponentName,
  componentFilename,
  parseStyle,
  propName,
  svgToComponent,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const options: Options = { name: 'Icon', language: 'tsx', sizeProp: true, colorProp: true };
const plain: Options = { ...options, language: 'jsx', sizeProp: false, colorProp: false };

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('propName', () => {
  it('maps SVG attribute names to React props', () => {
    expect(propName('stroke-width')).toBe('strokeWidth');
    expect(propName('fill-rule')).toBe('fillRule');
    expect(propName('class')).toBe('className');
    expect(propName('xlink:href')).toBe('xlinkHref');
    expect(propName('xml:space')).toBe('xmlSpace');
    expect(propName('viewBox')).toBe('viewBox');
    expect(propName('data-Name')).toBe('data-name');
    expect(propName('aria-label')).toBe('aria-label');
  });

  it('leaves out namespaces, editor attributes and event handlers', () => {
    expect(propName('xmlns')).toBeNull();
    expect(propName('xmlns:xlink')).toBeNull();
    expect(propName('inkscape:label')).toBeNull();
    expect(propName('onclick')).toBeNull();
    expect(propName('onLoad')).toBeNull();
  });
});

describe('parseStyle', () => {
  it('splits declarations outside quotes and parentheses', () => {
    expect(parseStyle('fill: red; background: url("a;b.png") ; --gap:2px;;bad')).toEqual([
      ['fill', 'red'],
      ['background', 'url("a;b.png")'],
      ['--gap', '2px'],
    ]);
    expect(parseStyle('')).toEqual([]);
  });
});

describe('svgToComponent', () => {
  it('converts the sample into a typed component with size and color props', () => {
    const { output, elements, dropped } = svgToComponent(s.sample, options);
    expect(output).toBe(
      [
        "import type { SVGProps } from 'react';",
        '',
        'type IconProps = SVGProps<SVGSVGElement> & {',
        '  size?: number | string;',
        '  color?: string;',
        '};',
        '',
        "export default function Icon({ size = 24, color = 'currentColor', ...props }: IconProps) {",
        '  return (',
        '    <svg',
        '      viewBox="0 0 24 24"',
        '      className="icon"',
        '      fill="currentColor"',
        '      width={size}',
        '      height={size}',
        '      color={color}',
        '      {...props}',
        '    >',
        '      <title>Bell</title>',
        '      <path',
        '        fill="currentColor"',
        '        fillRule="evenodd"',
        '        clipRule="evenodd"',
        '        d="M12 2a6 6 0 0 0-6 6v3.6l-1.7 3A1 1 0 0 0 5.2 16h13.6a1 1 0 0 0 .9-1.4l-1.7-3V8a6 6 0 0 0-6-6Z"',
        '      />',
        '      <path',
        '        stroke="currentColor"',
        '        strokeWidth="2"',
        '        strokeLinecap="round"',
        "        style={{ opacity: '0.8', strokeDasharray: '0' }}",
        '        d="M9.5 19a2.5 2.5 0 0 0 5 0"',
        '      />',
        '    </svg>',
        '  );',
        '}',
        '',
      ].join('\n'),
    );
    expect(elements).toBe(4);
    // The XML declaration is kept by nobody; the comment is counted as left out.
    expect(dropped).toBe(1);
  });

  it('keeps colors and sizes when both props are off, in plain JavaScript', () => {
    const { output } = svgToComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20"><rect fill="#f00" width="10" height="20"/></svg>',
      plain,
    );
    expect(output).toBe(
      [
        'export default function Icon({ ...props }) {',
        '  return (',
        '    <svg width="10" height="20" {...props}>',
        '      <rect fill="#f00" width="10" height="20" />',
        '    </svg>',
        '  );',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('adds a viewBox from width and height so the size prop scales the drawing', () => {
    const { output } = svgToComponent(
      '<svg width="48px" height="32"><path d="M0 0"/></svg>',
      options,
    );
    expect(output).toContain('size = 48');
    expect(output).toContain('viewBox="0 0 48 32"');
    expect(output).not.toContain('width="48px"');
  });

  it('keeps none, url() paints and stop colors', () => {
    const { output } = svgToComponent(
      '<svg viewBox="0 0 1 1" fill="none"><path stroke="url(#g)" fill="none"/><stop stop-color="#abc"/></svg>',
      options,
    );
    expect(output).toContain('<svg viewBox="0 0 1 1" fill="none"');
    expect(output).toContain('<path stroke="url(#g)" fill="none" />');
    expect(output).toContain('<stop stopColor="#abc" />');
    expect(output).toContain('size = 1');
  });

  it('removes scripts, event handlers, javascript links and editor markup', () => {
    const { output, dropped } = svgToComponent(
      '<svg xmlns:inkscape="x" inkscape:version="1" onload="alert(1)"><script>alert(2)</script><metadata>m</metadata><sodipodi:namedview/><a xlink:href=" java&#x09;script:alert(3)"><text>hi</text></a><a href="https://example.com/?a=1&amp;b=2">x</a></svg>',
      plain,
    );
    expect(output).not.toMatch(/alert|inkscape|sodipodi|metadata|onload|javascript/i);
    expect(output).toContain(`<a href={'https://example.com/?a=1&b=2'}>`);
    expect(dropped).toBe(6);
  });

  it('escapes text, quotes and style sheets for JSX', () => {
    const { output } = svgToComponent(
      `<svg><text>a &lt; b {c}</text><text>Grüße 日本 🎉</text><g data-x='say "hi"'/><style><![CDATA[.a{fill:red} .b::after{content:"\`\${x}"}]]></style></svg>`,
      plain,
    );
    expect(output).toContain(`{'a < b {c}'}`);
    expect(output).toContain('Grüße 日本 🎉');
    expect(output).toContain(`<g data-x={'say "hi"'} />`);
    expect(output).toContain('{`.a{fill:red} .b::after{content:"\\`\\${x}"}`}');
  });

  it('turns fill and stroke colors set in a style sheet into currentColor too', () => {
    // Drawing apps often export colors as classes (.cls-1{fill:#231f20}); left
    // alone, the color prop would have no effect on such an icon.
    const sheet =
      '<svg viewBox="0 0 2 2"><style>.cls-1{fill:#231F20;stroke : rgb(1, 2, 3) !important}\n.cls-2 { fill-opacity: .5; fill: none; stroke: url(#g); -webkit-text-stroke: red }</style><path class="cls-1"/></svg>';
    const { output } = svgToComponent(sheet, options);
    expect(output).toContain(
      '.cls-1{fill:currentColor;stroke : currentColor !important}\n.cls-2 { fill-opacity: .5; fill: none; stroke: url(#g); -webkit-text-stroke: red }',
    );
    expect(svgToComponent(sheet, plain).output).toContain(
      '.cls-1{fill:#231F20;stroke : rgb(1, 2, 3) !important}',
    );
  });

  it('reports malformed XML with its position, and a root that is not svg', () => {
    expect(() => svgToComponent('<svg><g></svg>', options)).toThrow(ToolError);
    expect(message(() => svgToComponent('<html><body/></html>', options))).toBe(s.notSvg('html'));
    expect(() => svgToComponent('', options)).toThrow(ToolError);
  });

  it('refuses a component name that is not a valid one', () => {
    expect(checkComponentName(' Logo2 ')).toBe('Logo2');
    for (const bad of ['icon', '2D', 'My-Icon', '', 'Ícone', 'A'.repeat(61)]) {
      expect(message(() => checkComponentName(bad))).toBe(s.badName);
    }
  });

  it('handles a large, deeply nested drawing in reasonable time', () => {
    const paths = '<path d="M0 0h1v1z" fill="#000"/>'.repeat(5000);
    const nested = `${'<g>'.repeat(200)}${paths}${'</g>'.repeat(200)}`;
    const started = performance.now();
    const { elements } = svgToComponent(`<svg viewBox="0 0 1 1">${nested}</svg>`, options);
    expect(elements).toBe(5201);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('componentFilename', () => {
  it('names the file after the component, with a fallback for an invalid name', () => {
    expect(componentFilename({ name: 'Bell', language: 'tsx' })).toBe('Bell.tsx');
    expect(componentFilename({ name: 'bell', language: 'jsx' })).toBe('Icon.jsx');
  });
});
