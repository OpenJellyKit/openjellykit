import { decodeXmlEntities, parseLength, parseViewBox } from '@/engines/svg-document';
import {
  describeXmlPosition,
  describeXmlProblem,
  parseXml,
  type XmlElement,
  type XmlNode,
} from '@/engines/xml-markup';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Converted = { output: string; elements: number; dropped: number };

/** Attribute names React spells differently from SVG, beyond the hyphen-to-camelCase rule. */
const RENAMED: Readonly<Record<string, string>> = {
  class: 'className',
  'xlink:href': 'xlinkHref',
  'xlink:title': 'xlinkTitle',
  'xlink:show': 'xlinkShow',
  'xlink:role': 'xlinkRole',
  'xlink:arcrole': 'xlinkArcrole',
  'xlink:actuate': 'xlinkActuate',
  'xlink:type': 'xlinkType',
  'xml:space': 'xmlSpace',
  'xml:lang': 'xmlLang',
  'xml:base': 'xmlBase',
  tabindex: 'tabIndex',
};

/** Colors that are not a paint to replace with currentColor. */
const KEEP_PAINT =
  /^(?:none|transparent|currentcolor|inherit|context-fill|context-stroke|url\(.*\))$/i;

function localName(name: string): string {
  const colon = name.indexOf(':');
  return colon === -1 ? name : name.slice(colon + 1);
}

function prefixOf(name: string): string | null {
  const colon = name.indexOf(':');
  return colon === -1 ? null : name.slice(0, colon);
}

/** The React prop name for an SVG attribute, or null when the attribute is left out. */
export function propName(attribute: string): string | null {
  const lower = attribute.toLowerCase();
  if (Object.hasOwn(RENAMED, lower)) return RENAMED[lower] ?? null;
  if (lower === 'xmlns' || lower.startsWith('xmlns:')) return null;
  // Editor bookkeeping (inkscape:, sodipodi:, sketch:, serif:…) means nothing to React.
  if (prefixOf(attribute) !== null) return null;
  // Event handlers are script, and a component should not carry them in from a file.
  if (/^on/i.test(attribute)) return null;
  if (/^(?:data|aria)-/.test(lower)) return lower;
  return attribute.replace(/[-:]([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/** CSS property to the key React's style object uses. Custom properties keep their name. */
function styleKey(property: string): string {
  const trimmed = property.trim();
  if (trimmed.startsWith('--')) return trimmed;
  return trimmed
    .toLowerCase()
    .replace(/^-(webkit|moz|ms)-/, (_, vendor: string) =>
      vendor === 'ms' ? 'ms-' : `${vendor[0]?.toUpperCase()}${vendor.slice(1)}-`,
    )
    .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/** Splits a style attribute on semicolons that are outside quotes and parentheses. */
export function parseStyle(text: string): [string, string][] {
  const declarations: [string, string][] = [];
  let depth = 0;
  let quote = '';
  let current = '';
  const flush = () => {
    const colon = current.indexOf(':');
    if (colon > 0) {
      const property = current.slice(0, colon).trim();
      const value = current.slice(colon + 1).trim();
      if (property && value && /^-{0,2}[A-Za-z][\w-]*$/.test(property)) {
        declarations.push([property, value]);
      }
    }
    current = '';
  };
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth++;
    } else if (char === ')') {
      depth = Math.max(0, depth - 1);
    } else if (char === ';' && depth === 0) {
      flush();
      continue;
    }
    current += char;
  }
  flush();
  return declarations;
}

/** A JavaScript string literal in single quotes. */
function jsString(value: string): string {
  return `'${value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')}'`;
}

/** A JSX attribute value: a plain quoted string when that is safe, an expression otherwise. */
function jsxValue(value: string): string {
  return /^[^"&{}<>\\\n\r]*$/.test(value) ? `"${value}"` : `{${jsString(value)}}`;
}

/** A JSX text child. Text that JSX would read as markup or code goes in an expression. */
function jsxText(value: string): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return /[{}<>&]/.test(collapsed) ? `{${jsString(collapsed)}}` : collapsed;
}

function templateLiteral(value: string): string {
  return `{\`${value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\`}`;
}

function isUnsafeLink(name: string, value: string): boolean {
  const lower = localName(name).toLowerCase();
  if (lower !== 'href') return false;
  // Browsers ignore control characters and whitespace in a scheme; so does this check.
  return /^javascript:/i.test(value.replace(/[\u0000-\u0020]/g, ''));
}

function paint(value: string, options: Options): string {
  return options.colorProp && !KEEP_PAINT.test(value.trim()) ? 'currentColor' : value;
}

type Context = { options: Options; elements: number; dropped: number };

function attributesOf(element: XmlElement, context: Context, isRoot: boolean): string[] {
  const { options } = context;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const attribute of element.attributes) {
    const value = decodeXmlEntities(attribute.value);
    const prop = propName(attribute.name);
    if (prop === null || isUnsafeLink(attribute.name, value)) {
      if (!/^xmlns/i.test(attribute.name)) context.dropped++;
      continue;
    }
    if (isRoot && options.sizeProp && (prop === 'width' || prop === 'height')) continue;
    if (seen.has(prop)) continue;
    seen.add(prop);
    if (prop === 'style') {
      const entries = parseStyle(value).map(([property, raw]) => {
        const v = property === 'fill' || property === 'stroke' ? paint(raw, options) : raw;
        return `${/^[A-Za-z]\w*$/.test(styleKey(property)) ? styleKey(property) : jsString(styleKey(property))}: ${jsString(v)}`;
      });
      if (entries.length > 0) out.push(code`style={{ ${entries.join(', ')} }}`);
      continue;
    }
    const finalValue = prop === 'fill' || prop === 'stroke' ? paint(value, options) : value;
    out.push(code`${prop}=${jsxValue(finalValue)}`);
  }
  if (isRoot) {
    if (!seen.has('viewBox')) {
      // Without a viewBox the drawing would not scale with the size prop.
      const width = parseLength(element.attributes.find((a) => a.name === 'width')?.value);
      const height = parseLength(element.attributes.find((a) => a.name === 'height')?.value);
      if (options.sizeProp && width && height) out.unshift(code`viewBox="0 0 ${width} ${height}"`);
    }
    if (options.colorProp && !seen.has('fill')) out.push(code`fill="currentColor"`);
    if (options.sizeProp) out.push(code`width={size}`, code`height={size}`);
    if (options.colorProp) out.push(code`color={color}`);
    out.push(code`{...props}`);
  }
  return out;
}

function renderElement(element: XmlElement, depth: number, context: Context): string[] {
  const name = element.name;
  const prefix = prefixOf(name);
  if (prefix !== null || /^(?:script|metadata)$/i.test(name)) {
    context.dropped++;
    return [];
  }
  context.elements++;
  const indent = '  '.repeat(depth);
  const attributes = attributesOf(element, context, depth === 2);
  const children = renderChildren(element, depth + 1, context);
  const open =
    attributes.length === 0
      ? `${indent}<${name}`
      : attributes.join(' ').length + indent.length + name.length < 90
        ? `${indent}<${name} ${attributes.join(' ')}`
        : [`${indent}<${name}`, ...attributes.map((a) => `${indent}  ${a}`)].join('\n');
  const multiline = open.includes('\n');
  if (children.length === 0) return [`${open}${multiline ? `\n${indent}/>` : ' />'}`];
  const onlyText = element.children.every((child) => child.kind !== 'element');
  const [single] = children;
  if (onlyText && children.length === 1 && single !== undefined && !multiline) {
    const text = single.trim();
    if (open.length + text.length + name.length < 100) return [`${open}>${text}</${name}>`];
  }
  return [`${open}${multiline ? `\n${indent}>` : '>'}`, ...children, `${indent}</${name}>`];
}

function renderChildren(element: XmlElement, depth: number, context: Context): string[] {
  const indent = '  '.repeat(depth);
  if (element.name === 'style') {
    const css = element.children
      .map((child: XmlNode) =>
        child.kind === 'cdata'
          ? child.raw.slice(9, -3)
          : child.kind === 'text'
            ? decodeXmlEntities(child.raw)
            : '',
      )
      .join('')
      .trim()
      // Exported icons often color their shapes through classes, so the color
      // prop has to reach the style sheet as well as the attributes.
      .replace(
        /(^|[{;\s])(fill|stroke)(\s*:\s*)([^;}!]+)/gi,
        (_, before: string, property: string, colon: string, value: string) => {
          const color = value.trimEnd();
          return `${before}${property}${colon}${paint(color, context.options)}${value.slice(color.length)}`;
        },
      );
    return css ? [`${indent}${templateLiteral(css)}`] : [];
  }
  const lines: string[] = [];
  for (const child of element.children) {
    if (child.kind === 'element') {
      for (const line of renderElement(child, depth, context)) lines.push(line);
    } else if (child.kind === 'text' || child.kind === 'cdata') {
      const raw = child.kind === 'cdata' ? child.raw.slice(9, -3) : decodeXmlEntities(child.raw);
      const text = jsxText(raw);
      if (text) lines.push(`${indent}${text}`);
    } else {
      context.dropped++;
    }
  }
  return lines;
}

export function checkComponentName(name: string): string {
  const trimmed = name.trim();
  if (!/^[A-Z][A-Za-z0-9_]{0,59}$/.test(trimmed)) throw new ToolError(s.badName);
  return trimmed;
}

/** The size the component starts at: the SVG's own width when it has one, else 24. */
function defaultSize(root: XmlElement): number {
  const width = parseLength(root.attributes.find((a) => a.name === 'width')?.value);
  if (width && width > 0 && width <= 4096) return Math.round(width * 100) / 100;
  const box = parseViewBox(root.attributes.find((a) => a.name === 'viewBox')?.value);
  if (box && box.width > 0 && box.width <= 4096) return Math.round(box.width * 100) / 100;
  return 24;
}

/** Converts SVG markup to the source of a React function component. */
export function svgToComponent(input: string, options: Options): Converted {
  const component = checkComponentName(options.name);
  const parsed = parseXml(input);
  if (!parsed.ok) {
    throw new ToolError(describeXmlProblem(parsed.problem), {
      detail: describeXmlPosition(parsed.problem),
    });
  }
  const root = parsed.document.root;
  if (localName(root.name).toLowerCase() !== 'svg' || prefixOf(root.name) !== null) {
    throw new ToolError(s.notSvg(root.name));
  }
  const context: Context = { options, elements: 0, dropped: 0 };
  // Comments and declarations outside the root are dropped too.
  context.dropped += parsed.document.nodes.filter(
    (node) => node.kind === 'comment' || node.kind === 'pi' || node.kind === 'doctype',
  ).length;
  const body = renderElement(root, 2, context).join('\n');

  const typescript = options.language === 'tsx';
  const params: string[] = [];
  if (options.sizeProp) params.push(code`size = ${defaultSize(root)}`);
  if (options.colorProp) params.push(code`color = 'currentColor'`);
  params.push(code`...props`);
  const lines: string[] = [];
  if (typescript) {
    lines.push(code`import type { SVGProps } from 'react';`, '');
    const extra: string[] = [];
    if (options.sizeProp) extra.push(code`  size?: number | string;`);
    if (options.colorProp) extra.push(code`  color?: string;`);
    lines.push(
      extra.length > 0
        ? code`type ${component}Props = SVGProps<SVGSVGElement> & {\n${extra.join('\n')}\n};`
        : code`type ${component}Props = SVGProps<SVGSVGElement>;`,
      '',
    );
    lines.push(
      code`export default function ${component}({ ${params.join(', ')} }: ${component}Props) {`,
    );
  } else {
    lines.push(code`export default function ${component}({ ${params.join(', ')} }) {`);
  }
  lines.push('  return (', body, '  );', '}');
  return { output: `${lines.join('\n')}\n`, elements: context.elements, dropped: context.dropped };
}

/** The download name: the component name with the extension for the language. */
export function componentFilename(options: Pick<Options, 'name' | 'language'>): string {
  const trimmed = options.name.trim();
  const name = /^[A-Z][A-Za-z0-9_]{0,59}$/.test(trimmed) ? trimmed : code`Icon`;
  return code`${name}.${options.language === 'jsx' ? 'jsx' : 'tsx'}`;
}
