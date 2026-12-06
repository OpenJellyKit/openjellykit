import { code } from '@/lib/strings';

const HIDE = 'data-docx-print-hide';
const PATH = 'data-docx-print-path';

/**
 * Marks, for print only, everything on the page except the document: each
 * sibling of the document's container and of its ancestors is hidden, and
 * the ancestors lose their spacing, so the printout is the pages alone. On
 * screen nothing changes. Returns the undo.
 */
export function printOnly(target: HTMLElement): () => void {
  const hidden: Element[] = [];
  const path: Element[] = [];
  for (let node: Element | null = target; node && node !== document.body;) {
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    for (const sibling of parent.children) {
      if (sibling !== node && !sibling.hasAttribute(HIDE)) {
        sibling.setAttribute(HIDE, '');
        hidden.push(sibling);
      }
    }
    if (parent !== document.body) {
      parent.setAttribute(PATH, '');
      path.push(parent);
    }
    node = parent;
  }
  return () => {
    for (const element of hidden) element.removeAttribute(HIDE);
    for (const element of path) element.removeAttribute(PATH);
  };
}

/** A CSS length the page size may take: digits and a unit, nothing else. */
function length(value: string | undefined): string | null {
  return value && /^\d+(?:\.\d+)?(?:pt|px|in|cm|mm)$/.test(value.trim()) ? value.trim() : null;
}

/**
 * The print rules: only the document, one sheet per laid-out page, no zoom,
 * no shadows, and the paper the first page asks for (the document's own page
 * size, so its margins come from the document).
 */
export function printCss(width?: string, height?: string): string {
  const w = length(width);
  const h = length(height);
  const size = w && h ? code`size: ${w} ${h};` : '';
  return code`@media print {
  [${HIDE}] { display: none !important; }
  [${PATH}], [data-docx-view] {
    margin: 0 !important; padding: 0 !important; border: 0 !important;
    box-shadow: none !important; max-width: none !important; max-height: none !important;
    width: auto !important; height: auto !important; overflow: visible !important;
    background: none !important; display: block !important; position: static !important;
    transform: none !important; zoom: 1 !important; contain: none !important;
  }
  [data-docx-view] .docx-wrapper > section.docx {
    margin: 0 !important; box-shadow: none !important; break-after: page; break-inside: auto;
  }
  [data-docx-view] .docx-wrapper > section.docx:last-of-type { break-after: auto; }
  [data-docx-view] * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}
@page { ${size} margin: 0; }`;
}
