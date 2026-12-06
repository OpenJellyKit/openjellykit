/**
 * ESLint rule: text a person will read must come from a strings table
 * (`defineStrings` in a tool's strings.ts, or the shared catalogue in
 * src/strings), not be written into the code that shows it. That is what lets
 * the whole site be translated later without touching every tool again.
 *
 * It cannot know what is shown and what is not, so it works from where a
 * string sits and what it looks like:
 *
 *   always text     JSX text; a string passed to toast(), ToolError(),
 *                   field.*(), pluralize(); a `label`, `title`, `placeholder`…
 *                   attribute or property
 *   looks like text starts with a capital and has lowercase letters
 *                   ("Direction", "Drop PDFs here"), or is two or more plain
 *                   words ("right now"), or is a template with words around
 *                   its values (`${count} files left`, `in ${time}`), or is a
 *                   word chosen inside a template (`${n} ${n === 1 ? 'page' : 'pages'}`)
 *   never text      imports, types, comparisons, object keys, class names,
 *                   styles, canvas settings, and arguments to APIs that take
 *                   identifiers (getContext('2d'), new TextDecoder('utf-8'))
 *
 * Output that is code rather than language (CSS, SQL, a file format) is marked
 * with the `code` tag from `@/lib/strings`:  code`background: ${value};`
 * Anything else the rule gets wrong takes an eslint-disable comment with the
 * reason.
 */

/** JSX attributes whose value is shown or read out. */
const VISIBLE_ATTRIBUTES = new Set([
  'label',
  'title',
  'placeholder',
  'alt',
  'hint',
  'help',
  'what',
  'noun',
  'nounPlural',
  'actionLabel',
  'dropTitle',
  'dropHint',
  'formTitle',
  'resultTitle',
  'controlsTitle',
  'previewTitle',
  'emptyHint',
  'summary',
  'text',
  'unit',
  'sample',
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'aria-roledescription',
  'aria-placeholder',
]);

/** JSX attributes whose value is never language, whatever it looks like. */
const SILENT_ATTRIBUTES = new Set([
  'className',
  'class',
  'style',
  'key',
  'id',
  'type',
  'role',
  'variant',
  'size',
  'tone',
  'layout',
  'mode',
  'source',
  'persist',
  'href',
  'src',
  'mime',
  'accept',
  'kind',
  'inputMode',
  'optionsPlacement',
  'htmlFor',
  'rel',
  'target',
  'name',
  'value',
  'defaultValue',
  'method',
  'autoComplete',
  'autoCapitalize',
  'spellCheck',
  'lang',
  'dir',
  'filename',
  'zipName',
  'profile',
  'd',
  'viewBox',
  'fill',
  'stroke',
  'transform',
  'points',
  'xmlns',
  'fontFamily',
  'textAnchor',
  'dominantBaseline',
]);

/** Object properties whose value is shown: readouts, notices, field extras. */
const VISIBLE_KEYS = new Set([
  'label',
  'title',
  'text',
  'hint',
  'help',
  'summary',
  'detail',
  'placeholder',
  'unit',
  'message',
  'note',
  'caption',
  'heading',
  'emptyHint',
  'noun',
  'nounPlural',
  'alt',
  'columns',
]);

/** Object properties whose value is an identifier for some API. */
const SILENT_KEYS = new Set([
  'kind',
  'tone',
  'type',
  'mime',
  'id',
  'key',
  'mode',
  'display',
  'format',
  'variant',
  'className',
  'class',
  'role',
  'name',
  'filename',
  'href',
  'src',
  'accept',
  'layout',
  'persist',
  'source',
  'size',
  'inputMode',
  'font',
  'fontFamily',
  'fillStyle',
  'strokeStyle',
  'textAlign',
  'textBaseline',
  'lineCap',
  'lineJoin',
  'timeZone',
  'locale',
  'weekday',
  'month',
  'year',
  'day',
  'hour',
  'minute',
  'second',
  'dateStyle',
  'timeStyle',
  'granularity',
  'style',
  'currency',
  'notation',
  'hash',
  'namedCurve',
  'displayName',
  'colorScheme',
  '@type',
  '@context',
  'applicationCategory',
  'operatingSystem',
  'changeFrequency',
  'priceCurrency',
]);

/** Functions whose string arguments are shown. */
const VISIBLE_CALLS = new Set(['toast', 'pluralize', 'plural']);

/** Functions and methods whose string arguments are identifiers or patterns. */
const SILENT_CALLS = new Set([
  'cx',
  'code',
  'defineStrings',
  'registerStrings',
  'require',
  'createElement',
  'createElementNS',
  'getContext',
  'querySelector',
  'querySelectorAll',
  'closest',
  'matches',
  'getAttribute',
  'setAttribute',
  'removeAttribute',
  'hasAttribute',
  'addEventListener',
  'removeEventListener',
  'dispatchEvent',
  'getElementById',
  'startsWith',
  'endsWith',
  'includes',
  'indexOf',
  'lastIndexOf',
  'split',
  'join',
  'replace',
  'replaceAll',
  'match',
  'matchAll',
  'test',
  'exec',
  'search',
  'padStart',
  'padEnd',
  'localeCompare',
  'normalize',
  'toLocaleString',
  'toLocaleDateString',
  'toLocaleTimeString',
  'canPlayType',
  'isTypeSupported',
  'importKey',
  'digest',
  'sign',
  'verify',
  'deriveKey',
  'deriveBits',
  'generateKey',
  'exportKey',
  'encrypt',
  'decrypt',
  'getItem',
  'setItem',
  'removeItem',
  'useStoredState',
  'log',
  'warn',
  'error',
  'debug',
  'info',
  'mark',
  'measure',
  'createWorkerClient',
  'format',
  'parse',
  'toBlob',
  'convertToBlob',
  'toDataURL',
  'canvasToBlob',
  'bytesToBlob',
  'downloadText',
  'downloadBlob',
  'mimeFromName',
  'replaceExtension',
  'withSuffix',
  'matchesAccept',
  'supports',
  'setProperty',
  'getPropertyValue',
  'postMessage',
]);

/** Constructors whose string arguments are identifiers, patterns or internal messages. */
const SILENT_CONSTRUCTORS = new Set([
  'URL',
  'URLSearchParams',
  'Worker',
  'RegExp',
  'TextDecoder',
  'TextEncoder',
  'Blob',
  'File',
  'Date',
  'Error',
  'TypeError',
  'RangeError',
  'DOMException',
  'Map',
  'Set',
  'NumberFormat',
  'DateTimeFormat',
  'PluralRules',
  'Segmenter',
  'Collator',
  'RelativeTimeFormat',
  'ListFormat',
  'Decimal',
  'CustomEvent',
  'Event',
  'FontFace',
  'Path2D',
]);

const COMPARISONS = new Set(['===', '!==', '==', '!=', 'in', 'instanceof', '<', '>', '<=', '>=']);

/** Wrappers a string can sit inside without changing where it ends up. */
const TRANSPARENT = new Set([
  'ConditionalExpression',
  'LogicalExpression',
  'TemplateLiteral',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ArrayExpression',
  'SequenceExpression',
]);

const hasLower = (text) => /\p{Ll}/u.test(text);

/** "Direction", "Drop PDFs here", "PNG image": a capital first, lowercase somewhere. */
function isCapitalisedText(text) {
  const trimmed = text.trim().replace(/^[^\p{L}\p{N}]+/u, '');
  if (!/^\p{Lu}/u.test(trimmed) || !hasLower(trimmed)) return false;
  const [first = ''] = trimmed.split(/\s+/);
  return /\s/.test(trimmed) || hasLower(first);
}

/** "right now", "or click to choose": two or more plain words. Class lists have hyphens and digits. */
function isPlainWords(text) {
  const tokens = text.trim().split(/\s+/);
  return tokens.length >= 2 && tokens.every((token) => /^[\p{L}'’]+[,.:;!?…]?$/u.test(token));
}

/** A lowercase word standing on its own inside a template: "${count} files left", "in ${time}". */
const LOOSE_WORD = /(?:^|\s)\p{Ll}{2,}(?=\s|$|[.,:;!?)])/u;

/**
 * A word picked by a condition inside a template, the usual way a plural is
 * built by hand:  `${count} ${count === 1 ? 'page' : 'pages'}`
 */
function isWordChosenInTemplate(node) {
  const { parent } = node;
  return (
    parent.type === 'ConditionalExpression' &&
    parent.test !== node &&
    parent.parent?.type === 'TemplateLiteral' &&
    parent.parent.parent?.type !== 'TaggedTemplateExpression' &&
    /^\p{Ll}{3,}$/u.test(node.value)
  );
}

function calleeName(callee) {
  if (!callee) return null;
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') {
    return callee.property.name;
  }
  return null;
}

function isFieldBuilder(callee) {
  return (
    callee?.type === 'MemberExpression' &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'field'
  );
}

function attributeName(attribute) {
  const { name } = attribute;
  return name.type === 'JSXNamespacedName' ? `${name.namespace.name}:${name.name.name}` : name.name;
}

function keyName(property) {
  if (property.computed) return null;
  if (property.key.type === 'Identifier') return property.key.name;
  if (property.key.type === 'Literal') return String(property.key.value);
  return null;
}

/**
 * Where a string ends up: 'visible' (shown for certain), 'silent' (never
 * language), or 'unknown' (judge it by how it reads).
 */
export function positionOf(node) {
  let child = node;
  let parent = node.parent;
  let insideObject = false;

  while (parent) {
    switch (parent.type) {
      case 'ImportDeclaration':
      case 'ImportExpression':
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
      case 'TSLiteralType':
      case 'TSImportType':
      case 'TSEnumMember':
      case 'TSExternalModuleReference':
      case 'SwitchCase':
        return 'silent';
      case 'ExpressionStatement':
        // 'use client'
        return parent.directive ? 'silent' : 'unknown';
      case 'TaggedTemplateExpression':
        return calleeName(parent.tag) === 'code' ? 'silent' : 'unknown';
      case 'MemberExpression':
        return parent.property === child ? 'silent' : 'unknown';
      case 'BinaryExpression':
        if (COMPARISONS.has(parent.operator)) return 'silent';
        break;
      case 'AssignmentExpression': {
        // context.font = 'bold 12px sans-serif'
        const { left } = parent;
        if (left.type === 'MemberExpression' && left.property.type === 'Identifier') {
          if (SILENT_KEYS.has(left.property.name)) return 'silent';
          if (VISIBLE_KEYS.has(left.property.name)) return 'visible';
        }
        return 'unknown';
      }
      case 'JSXAttribute': {
        const name = attributeName(parent);
        if (VISIBLE_ATTRIBUTES.has(name)) return 'visible';
        if (SILENT_ATTRIBUTES.has(name) || name.startsWith('data-')) return 'silent';
        if (name.startsWith('aria-')) return 'silent';
        return 'unknown';
      }
      case 'JSXExpressionContainer':
        if (parent.parent?.type === 'JSXElement' || parent.parent?.type === 'JSXFragment') {
          return 'visible';
        }
        break;
      case 'Property': {
        if (parent.key === child && !parent.computed) return 'silent';
        const name = keyName(parent);
        if (name && SILENT_KEYS.has(name)) return 'silent';
        if (name && VISIBLE_KEYS.has(name)) return 'visible';
        insideObject = true;
        break;
      }
      case 'PropertyDefinition':
      case 'MethodDefinition':
      case 'TSPropertySignature':
        return parent.key === child ? 'silent' : 'unknown';
      case 'CallExpression': {
        if (parent.callee === child) return 'unknown';
        const name = calleeName(parent.callee);
        if (isFieldBuilder(parent.callee)) {
          // field.select(label, { value: 'Label' }, defaultValue): the label
          // and the choices are text; the default names a choice.
          const index = parent.arguments.indexOf(child);
          const choices = name === 'select' || name === 'segmented';
          if (index === 0 || (choices && index === 1)) return 'visible';
          return (choices && index === 2) || name === 'color' ? 'silent' : 'unknown';
        }
        if (name && VISIBLE_CALLS.has(name)) return 'visible';
        if (name && SILENT_CALLS.has(name)) return 'silent';
        return 'unknown';
      }
      case 'NewExpression': {
        const name = calleeName(parent.callee);
        if (name === 'ToolError') return insideObject ? 'unknown' : 'visible';
        if (name && SILENT_CONSTRUCTORS.has(name)) return 'silent';
        return 'unknown';
      }
      case 'ObjectExpression':
        break;
      default:
        if (!TRANSPARENT.has(parent.type) && parent.type !== 'BinaryExpression') return 'unknown';
    }
    child = parent;
    parent = parent.parent;
  }
  return 'unknown';
}

/** The text of a template literal with each value replaced by a marker. */
export function templateText(node) {
  return node.quasis.map((quasi) => quasi.value.cooked ?? '').join('\u0000');
}

/** Whether a string in this position, reading like this, is something a person sees. */
export function isUserVisible(text, position, isTemplate = false) {
  if (position === 'silent' || !hasLower(text)) return false;
  const parts = text.split('\u0000');
  if (position === 'visible') return parts.some((part) => /\p{L}{2,}/u.test(part));
  if (isCapitalisedText(parts[0] ?? '')) return true;
  if (isTemplate && parts.length > 1) return parts.some((part) => LOOSE_WORD.test(part));
  return isPlainWords(text);
}

const rule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Text people read belongs in a strings table, not in the code that shows it.',
    },
    schema: [],
    messages: {
      hardcoded:
        'Move this text into strings.ts and use it as s.<key>: "{{text}}". For output that is code rather than language, use the `code` tag from @/lib/strings.',
    },
  },
  create(context) {
    const report = (node, text) =>
      context.report({
        node,
        messageId: 'hardcoded',
        data: {
          text: text
            .replace(/\u0000/g, '…')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 60),
        },
      });

    return {
      JSXText(node) {
        if (/\p{L}{2,}/u.test(node.value)) report(node, node.value);
      },
      Literal(node) {
        if (typeof node.value !== 'string') return;
        const position = positionOf(node);
        if (
          isUserVisible(node.value, position) ||
          (position !== 'silent' && isWordChosenInTemplate(node))
        ) {
          report(node, node.value);
        }
      },
      TemplateLiteral(node) {
        // A template nested in another is judged as part of the outer one.
        if (node.parent.type === 'TemplateLiteral') return;
        const text = templateText(node);
        if (isUserVisible(text, positionOf(node), node.expressions.length > 0)) report(node, text);
      },
    };
  },
};

export default rule;
