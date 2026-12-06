import { ToolError } from '@/lib/errors';
import { layoutXml, type XmlLayout } from './format';
import { MAX_DEPTH, parseXml, type XmlProblem, type XmlStats } from './parse';
import { s } from './strings';

export { MAX_DEPTH, parseXml, positionOf } from './parse';
export type {
  XmlAttribute,
  XmlDocument,
  XmlElement,
  XmlNode,
  XmlParseResult,
  XmlProblem,
  XmlProblemCode,
  XmlStats,
} from './parse';
export type { XmlLayout } from './format';

/** The sentence that explains a well-formedness problem. */
export function describeXmlProblem(problem: XmlProblem): string {
  const name = problem.name ?? '';
  switch (problem.code) {
    case 'empty':
      return s.empty;
    case 'noRoot':
      return s.noRoot;
    case 'multipleRoots':
      return s.multipleRoots(name);
    case 'textOutsideRoot':
      return s.textOutsideRoot;
    case 'unclosedTag':
      return s.unclosedTag(name, problem.openedLine ?? problem.line);
    case 'unfinishedTag':
      return s.unfinishedTag(name);
    case 'mismatchedTag':
      return s.mismatchedTag(name, problem.expected ?? '', problem.openedLine ?? problem.line);
    case 'unexpectedEndTag':
      return s.unexpectedEndTag(name);
    case 'badEndTag':
      return s.badEndTag(name);
    case 'badName':
      return s.badName;
    case 'strayLessThan':
      return s.strayLessThan;
    case 'badMarkup':
      return s.badMarkup;
    case 'missingSpace':
      return s.missingSpace;
    case 'badAttribute':
      return s.badAttribute;
    case 'attributeWithoutValue':
      return s.attributeWithoutValue(name);
    case 'unquotedAttribute':
      return s.unquotedAttribute(name);
    case 'duplicateAttribute':
      return s.duplicateAttribute(name);
    case 'ltInAttribute':
      return s.ltInAttribute(name);
    case 'badEntity':
      return s.badEntity;
    case 'undefinedEntity':
      return s.undefinedEntity(name);
    case 'badCharRef':
      return s.badCharRef;
    case 'illegalChar':
      return s.illegalChar(name);
    case 'unclosedComment':
      return s.unclosedComment;
    case 'doubleHyphen':
      return s.doubleHyphen;
    case 'unclosedCdata':
      return s.unclosedCdata;
    case 'cdataOutsideRoot':
      return s.cdataOutsideRoot;
    case 'cdataEndInText':
      return s.cdataEndInText;
    case 'unclosedPi':
      return s.unclosedPi;
    case 'misplacedDeclaration':
      return s.misplacedDeclaration;
    case 'badDeclaration':
      return s.badDeclaration;
    case 'unclosedDoctype':
      return s.unclosedDoctype;
    case 'misplacedDoctype':
      return s.misplacedDoctype;
    case 'tooDeep':
      return s.tooDeep(MAX_DEPTH);
  }
}

/** "Line 3, column 8" for a problem. */
export function describeXmlPosition(problem: XmlProblem): string {
  return s.position(problem.line, problem.column);
}

/**
 * Re-lays out well-formed XML. Throws a ToolError naming the first
 * well-formedness problem, with its position as the detail.
 */
export function formatXml(text: string, layout: XmlLayout): { output: string; stats: XmlStats } {
  const result = parseXml(text);
  if (!result.ok) {
    throw new ToolError(describeXmlProblem(result.problem), {
      detail: describeXmlPosition(result.problem),
    });
  }
  return { output: layoutXml(text, result.document, layout), stats: result.stats };
}
