import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/svg-document', {
  empty: 'There is no SVG here yet. Paste the markup or open an .svg file.',
  noRoot: 'No SVG element was found. An SVG file starts with an <svg> tag.',
  noRootDetail: 'Only an XML declaration, comments or a doctype may come before it.',
  notSvg: (name: string) => `The document starts with <${name}>, not <svg>.`,
  textBeforeRoot: 'There is text before the first tag, so this is not an SVG document.',
  unclosedTag: 'The opening <svg> tag is never closed, so the file is cut short or damaged.',
  unclosedProlog: 'A comment, declaration or doctype before the <svg> tag is never closed.',
});
