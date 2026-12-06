// The code editor: a view in the page, editing with undo, search, a linter,
// and every language package parsing a sample without an error node.
export const runsIn = ['browser'] as const;

export const expected = {
  edited: 'const total = 1;\nlet next = total + 1;',
  undone: 'const total = 1;',
  rendered: true,
  searchOpen: true,
  diagnostics: 1,
  languages: {
    javascript: ['Script', 0],
    typescript: ['Script', 0],
    html: ['Document', 0],
    css: ['StyleSheet', 0],
    json: ['JsonText', 0],
    markdown: ['Document', 0],
    sql: ['Script', 0],
    xml: ['Document', 0],
    yaml: ['Stream', 0],
  },
};

export default async function check() {
  const [{ EditorView, basicSetup }, { undo }, { openSearchPanel, searchPanelOpen }] =
    await Promise.all([
      import('codemirror'),
      import('@codemirror/commands'),
      import('@codemirror/search'),
    ]);
  const [{ linter, forceLinting, diagnosticCount }, { syntaxTree }] = await Promise.all([
    import('@codemirror/lint'),
    import('@codemirror/language'),
  ]);
  const [js, html, css, json, markdown, sql, xml, yaml] = await Promise.all([
    import('@codemirror/lang-javascript'),
    import('@codemirror/lang-html'),
    import('@codemirror/lang-css'),
    import('@codemirror/lang-json'),
    import('@codemirror/lang-markdown'),
    import('@codemirror/lang-sql'),
    import('@codemirror/lang-xml'),
    import('@codemirror/lang-yaml'),
  ]);
  await import('@codemirror/autocomplete');

  const parent = document.createElement('div');
  document.body.append(parent);
  const lintTotal = linter((view) => {
    const at = view.state.doc.toString().indexOf('total');
    return at < 0 ? [] : [{ from: at, to: at + 5, severity: 'warning', message: 'sample' }];
  });
  const view = new EditorView({
    doc: 'const total = 1;',
    extensions: [basicSetup, js.javascript(), lintTotal],
    parent,
  });
  view.dispatch({ changes: { from: view.state.doc.length, insert: '\nlet next = total + 1;' } });
  const edited = view.state.doc.toString();
  forceLinting(view);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const diagnostics = diagnosticCount(view.state);
  openSearchPanel(view);
  const searchOpen = searchPanelOpen(view.state);
  const rendered = (parent.querySelector('.cm-content')?.textContent ?? '').includes('let next');
  // A dispatch made in the same moment joins the same undo event.
  undo(view);
  const undone = view.state.doc.toString();
  syntaxTree(view.state);
  view.destroy();
  parent.remove();

  const samples = {
    javascript: [js.javascript(), 'export const f = (a) => a?.b ?? 1;'],
    typescript: [js.javascript({ typescript: true }), 'let n: number = 1 as const;'],
    html: [html.html(), '<!doctype html><p class="a">Hi<br></p>'],
    css: [css.css(), '.a > b:hover { color: rgb(0 0 0 / 50%); }'],
    json: [json.json(), '{"a": [1, true, null]}'],
    markdown: [markdown.markdown(), '# Title\n\n- item **bold**\n'],
    sql: [sql.sql(), 'SELECT a, count(*) FROM t WHERE b = 1 GROUP BY a;'],
    xml: [xml.xml(), '<?xml version="1.0"?><a b="c"><d/></a>'],
    yaml: [yaml.yaml(), 'a: 1\nlist:\n  - b\n'],
  } as const;
  const languages = Object.fromEntries(
    Object.entries(samples).map(([name, [support, text]]) => {
      const tree = support.language.parser.parse(text);
      let errors = 0;
      tree.iterate({
        enter: (node) => {
          if (node.type.isError) errors += 1;
        },
      });
      return [name, [tree.topNode.type.name, errors]];
    }),
  );

  return { edited, undone, rendered, searchOpen, diagnostics, languages };
}
