// The browser build of mammoth, the form DEPENDENCIES.md verifies, has the same API as the package.
declare module 'mammoth/mammoth.browser' {
  import type Mammoth from 'mammoth';

  const mammoth: typeof Mammoth;
  export default mammoth;
}
