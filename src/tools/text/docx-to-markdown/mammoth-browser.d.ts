// The browser build of mammoth ships without its own declaration; its API is
// the package's main entry, which does.
declare module 'mammoth/mammoth.browser' {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- the only way to re-export an `export =` declaration
  import mammoth = require('mammoth');
  export = mammoth;
}
