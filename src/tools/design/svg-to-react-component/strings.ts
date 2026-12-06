import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/svg-to-react-component', {
  inputLabel: 'SVG',
  inputPlaceholder: 'Paste SVG markup, or open an .svg file',
  outputLabel: 'React component',
  name: 'Component name',
  language: 'Language',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  sizeProp: 'Size prop',
  sizeHelp: 'Replace the fixed width and height with a size prop.',
  colorProp: 'Color prop',
  colorHelp:
    'Turn every fill and stroke color into currentColor, set by a color prop. Leave it off to keep a multicolor icon’s colors.',
  notSvg: (name: string) => `The document’s root element is <${name}>, not <svg>.`,
  badName:
    'A component name must start with a capital letter and use only letters, digits and underscores.',
  notice: (elements: number, dropped: number) =>
    dropped > 0
      ? `Converted ${pluralize(elements, 'element')}. Left out ${pluralize(dropped, 'item')} that an editor or a script added and a component does not need.`
      : `Converted ${pluralize(elements, 'element')}.`,
  sample: `<?xml version="1.0" encoding="UTF-8"?>
<!-- Exported from a drawing app -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="24" height="24" viewBox="0 0 24 24" class="icon">
  <title>Bell</title>
  <path fill="#1F2937" fill-rule="evenodd" clip-rule="evenodd" d="M12 2a6 6 0 0 0-6 6v3.6l-1.7 3A1 1 0 0 0 5.2 16h13.6a1 1 0 0 0 .9-1.4l-1.7-3V8a6 6 0 0 0-6-6Z"/>
  <path stroke="#1F2937" stroke-width="2" stroke-linecap="round" style="opacity: 0.8; stroke-dasharray: 0" d="M9.5 19a2.5 2.5 0 0 0 5 0"/>
</svg>`,
});
