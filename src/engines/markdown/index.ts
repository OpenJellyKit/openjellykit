/**
 * Markdown to HTML, and HTML that is safe to hand to someone.
 *
 * Shared by the Markdown editor, preview, diff and converter. Rendering is
 * marked's; every result that reaches a page or a file passes DOMPurify first:
 * through <SafeHtml> when it is displayed, through cleanHtmlSource when it is
 * written out as source.
 */
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import { s } from './strings';

export type MarkdownOptions = {
  /** GitHub Flavored Markdown: tables, task lists, strikethrough, bare links. */
  gfm: boolean;
  /** A single line break becomes <br>, as in comments on GitHub. */
  breaks: boolean;
};

const loadMarked = lazyLib(() => import('marked'));

/**
 * The HTML marked makes from the source. It is NOT sanitised: raw HTML in the
 * Markdown passes through. Display it with <SafeHtml> or clean it with
 * cleanHtmlSource before it goes anywhere.
 */
export async function renderMarkdown(source: string, options: MarkdownOptions): Promise<string> {
  const { Marked } = await loadMarked();
  const marked = new Marked({ gfm: options.gfm, breaks: options.breaks, async: false });
  marked.use({
    renderer: {
      // A form control would be stripped by the sanitiser and could not be ticked
      // anyway, so a task's state is shown as a symbol with a spoken name.
      checkbox({ checked }) {
        const label = checked ? s.taskDone : s.taskOpen;
        return code`<span role="img" aria-label="${label}">${checked ? '☑' : '☐'}</span> `;
      },
    },
  });
  try {
    return marked.parse(source, { async: false });
  } catch (error) {
    // marked recurses once per level of nesting; thousands of > or list levels
    // exhaust the stack. Say so instead of failing as a bug.
    if (error instanceof RangeError) throw new ToolError(s.tooDeep);
    throw error;
  }
}

const FORBID_TAGS = [
  'style',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'iframe',
  'object',
  'embed',
];
const FORBID_ATTR = ['style', 'srcset', 'ping', 'formaction'];

// A separate purifier from the one in @/lib/sanitize: that one rewrites every
// link to open in a new tab with rel="nofollow", which is right for showing
// untrusted HTML here but wrong for HTML a person is going to publish.
const loadPurifier = lazyLib(async () => {
  const { default: createDOMPurify } = await import('dompurify');
  const purifier = createDOMPurify(window);
  if (!purifier.isSupported) throw new ToolError(s.unsupported);
  return purifier;
});

export type CleanHtml = {
  html: string;
  /** How many elements or attributes were taken out. */
  removed: number;
};

/**
 * HTML with scripts, event handlers, styles, forms and embedded documents
 * removed, links and formatting left as they were, and a count of what was
 * removed. For HTML that is written out as source or saved as a file.
 */
export async function cleanHtml(html: string): Promise<CleanHtml> {
  const purifier = await loadPurifier();
  const clean = purifier.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOW_DATA_ATTR: false,
  });
  return { html: clean, removed: purifier.removed.length };
}

export async function cleanHtmlSource(html: string): Promise<string> {
  return (await cleanHtml(html)).html;
}

/** Markdown straight to cleaned HTML. */
export async function markdownToCleanHtml(
  source: string,
  options: MarkdownOptions,
): Promise<string> {
  return cleanHtmlSource(await renderMarkdown(source, options));
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** An ATX heading's text without trailing blanks or a closing # run that follows a blank. */
function withoutClosingRun(text: string): string {
  let end = text.trimEnd().length;
  let hashes = end;
  while (hashes > 0 && text.charAt(hashes - 1) === '#') hashes -= 1;
  if (hashes < end && (hashes === 0 || /[ \t]/.test(text.charAt(hashes - 1)))) end = hashes;
  return text.slice(0, end).trimEnd();
}

/**
 * The text of the first heading (ATX "# Title" or setext "Title\n===="), with
 * the commonest inline marks removed, or '' when there is none.
 */
export function firstHeading(source: string): string {
  // Simple patterns plus closingRun keep this linear: a lazy group followed by a
  // starred class backtracks quadratically on a long run of spaces.
  const atx = /^ {0,3}#{1,6}[ \t]+(\S.*)$/m.exec(source);
  const setext = /^ {0,3}(\S.*)\n {0,3}(?:=+|-+)[ \t]*$/m.exec(source);
  const atxText = atx?.[1] === undefined ? undefined : withoutClosingRun(atx[1]);
  const pick =
    atx && setext ? (atx.index <= setext.index ? atxText : setext[1]) : (atxText ?? setext?.[1]);
  return (pick ?? '')
    .replace(/!?\[([^[\]]*)\]\([^()]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

/**
 * A complete HTML page around a cleaned fragment, with a readable default
 * style. The title is escaped; the body must already be clean.
 */
export function htmlDocument(cleanBody: string, title: string): string {
  const safeTitle = escapeHtml(title.trim() || s.untitled);
  return code`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
body { max-width: 46rem; margin: 2rem auto; padding: 0 1rem; font: 16px/1.6 system-ui, sans-serif; color: #1f2328; }
pre, code { font-family: ui-monospace, monospace; font-size: 0.9em; }
pre { padding: 1rem; overflow: auto; background: #f6f8fa; border-radius: 6px; }
code { background: #f6f8fa; padding: 0.1em 0.3em; border-radius: 4px; }
pre code { background: none; padding: 0; }
blockquote { margin: 0; padding: 0 1rem; color: #59636e; border-left: 4px solid #d1d9e0; }
table { border-collapse: collapse; }
th, td { border: 1px solid #d1d9e0; padding: 0.4rem 0.8rem; }
img { max-width: 100%; }
</style>
</head>
<body>
${cleanBody}
</body>
</html>
`;
}
