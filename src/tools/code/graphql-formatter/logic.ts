import type { DocumentNode, GraphQLError } from 'graphql';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import type { Options } from './options';
import { s } from './strings';

const loadGraphql = lazyLib(async () => {
  const [graphql, { validateSDL }] = await Promise.all([
    import('graphql'),
    import('graphql/validation/validate.js'),
  ]);
  return { ...graphql, validateSDL };
});
const loadPrettier = lazyLib(async () => {
  const [prettier, plugin] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/graphql'),
  ]);
  return { prettier, plugin };
});

/** The most lexical tokens a document may have; past this the parser stops. */
export const MAX_TOKENS = 500_000;
const MAX_ISSUES_SHOWN = 8;

export type GraphqlResult = {
  output: string;
  /** One sentence on what the document holds. */
  summary: string;
  /** Schema problems and remarks about the output, each a sentence. */
  warnings: string[];
};

function reasonOf(error: GraphQLError): string {
  return error.message.replace(/^Syntax Error:\s*/, '');
}

/** Out of stack: V8 and JavaScriptCore throw a RangeError, SpiderMonkey an InternalError. */
function isStackOverflow(error: unknown): boolean {
  return error instanceof RangeError || (error instanceof Error && error.name === 'InternalError');
}

function readError(error: unknown): ToolError | undefined {
  if (isStackOverflow(error)) {
    return new ToolError(s.tooDeep, { detail: s.tooDeepDetail, cause: error });
  }
  const graphqlError = error as Partial<GraphQLError>;
  if (typeof graphqlError.message !== 'string' || !Array.isArray(graphqlError.locations)) {
    return undefined;
  }
  if (/more than \d+ tokens/.test(graphqlError.message)) {
    return new ToolError(s.tooManyTokens(MAX_TOKENS), { cause: error });
  }
  const location = graphqlError.locations[0];
  const reason = reasonOf(graphqlError as GraphQLError);
  return new ToolError(s.invalid, {
    detail: location ? s.atLineColumn(location.line, location.column, reason) : reason,
    cause: error,
  });
}

type Graphql = Awaited<ReturnType<typeof loadGraphql>>;

/**
 * Checks the schema definitions of a document on their own: unknown types and
 * directives, duplicates, extensions of missing types, then (when those pass)
 * the rules for a valid schema, such as interface fields being implemented.
 * A document with no Query type is taken as part of a larger schema, so the
 * missing root type is not reported.
 */
function checkSchema(document: DocumentNode, graphql: Graphql): string[] {
  const definitions = document.definitions.filter(
    (node) => graphql.isTypeSystemDefinitionNode(node) || graphql.isTypeSystemExtensionNode(node),
  );
  if (definitions.length === 0) return [];
  const sdl: DocumentNode = { kind: graphql.Kind.DOCUMENT, definitions };
  let errors: readonly GraphQLError[] = graphql.validateSDL(sdl);
  if (errors.length === 0) {
    try {
      const schema = graphql.buildASTSchema(sdl, { assumeValidSDL: true });
      errors = graphql
        .validateSchema(schema)
        .filter((error) => schema.getQueryType() || !/^Query root type/.test(error.message));
    } catch (error) {
      if (isStackOverflow(error)) throw error;
      // A schema the builder cannot assemble has already been described by validateSDL.
      errors = [];
    }
  }
  return errors.map((error) => {
    const location = error.locations?.[0];
    return location
      ? s.schemaIssueAt(location.line, location.column, error.message)
      : error.message;
  });
}

function summarise(document: DocumentNode, graphql: Graphql): string {
  let operations = 0;
  let fragments = 0;
  let schema = 0;
  for (const node of document.definitions) {
    if (node.kind === graphql.Kind.OPERATION_DEFINITION) operations++;
    else if (node.kind === graphql.Kind.FRAGMENT_DEFINITION) fragments++;
    else schema++;
  }
  const parts: string[] = [];
  if (operations > 0) parts.push(s.operations(operations));
  if (fragments > 0) parts.push(s.fragments(fragments));
  if (schema > 0) parts.push(s.schemaDefinitions(schema));
  return s.valid(parts.join(', '));
}

async function pretty(source: string, options: Options): Promise<string> {
  const { prettier, plugin } = await loadPrettier();
  return prettier.format(source, {
    parser: 'graphql',
    plugins: [plugin],
    useTabs: options.indent === 'tab',
    tabWidth: options.indent === '4' ? 4 : 2,
    endOfLine: 'lf',
  });
}

/**
 * Checks that `source` is a GraphQL document, checks its schema definitions,
 * and prints it formatted (keeping # comments and descriptions) or compact.
 * Throws a ToolError with the line and column of a syntax error.
 */
export async function formatGraphql(source: string, options: Options): Promise<GraphqlResult> {
  if (source.trim() === '') return { output: '', summary: '', warnings: [] };
  const graphql = await loadGraphql();
  let document: DocumentNode;
  try {
    document = graphql.parse(source, { maxLexicalTokens: MAX_TOKENS });
  } catch (error) {
    throw readError(error) ?? error;
  }
  if (document.definitions.length === 0) throw new ToolError(s.onlyComments);

  let problems: string[];
  try {
    problems = checkSchema(document, graphql);
  } catch (error) {
    throw readError(error) ?? error;
  }
  const warnings: string[] = [];
  const hasSchema = document.definitions.some(
    (node) => graphql.isTypeSystemDefinitionNode(node) || graphql.isTypeSystemExtensionNode(node),
  );
  if (problems.length > 0) {
    warnings.push(s.schemaIssues(problems.length), ...problems.slice(0, MAX_ISSUES_SHOWN));
    if (problems.length > MAX_ISSUES_SHOWN) {
      warnings.push(s.andMore(problems.length - MAX_ISSUES_SHOWN));
    }
  }

  let output: string;
  if (options.indent === 'compact') {
    output = graphql.stripIgnoredCharacters(source);
    if (/#/.test(source) && output.length < source.length) warnings.push(s.commentsDropped);
  } else {
    try {
      output = await pretty(source, options);
    } catch {
      // The library's own printer: every construct it parsed, without # comments.
      try {
        output = `${graphql.print(document)}\n`;
      } catch (error) {
        throw readError(error) ?? error;
      }
      warnings.push(s.printerFallback);
    }
  }
  const summary =
    hasSchema && problems.length === 0
      ? `${summarise(document, graphql)} ${s.schemaClean}`
      : summarise(document, graphql);
  return { output, summary, warnings };
}
