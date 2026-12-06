/**
 * The lengths a page's title and meta description must keep, and the one way a page's
 * document title is put together.
 *
 * Search results cut a title after about 65 characters and rewrite one that says too little;
 * a description under 100 characters leaves the snippet to chance and one over 160 is cut.
 * Every page is held to these ranges: tool and category pages by `pnpm test` and the build,
 * every page of the export by scripts/site-health.mjs, which the build runs last.
 */

export const TITLE_LENGTH = { min: 30, max: 65 } as const;
export const DESCRIPTION_LENGTH = { min: 100, max: 160 } as const;

const SEPARATOR = ' · ';

const fits = (text: string, range: { min: number; max: number }) =>
  text.length >= range.min && text.length <= range.max;

/**
 * The document title of a page: its own title, then the site name. When that is too short to
 * say what the page is, the first descriptor that brings it into range goes between them (a
 * tool's category, for example: "Crop PDF · PDF Tools · Site"). When it is too long, the site
 * name is left off before anything else. If nothing fits, the plain form is returned, and
 * validation reports it.
 */
export function composeTitle(
  title: string,
  siteName: string,
  descriptors: readonly string[] = [],
): string {
  const plain = [title, siteName].join(SEPARATOR);
  const candidates = [
    plain,
    ...descriptors.map((descriptor) => [title, descriptor, siteName].join(SEPARATOR)),
    ...descriptors.map((descriptor) => [title, descriptor].join(SEPARATOR)),
    title,
  ];
  return candidates.find((candidate) => fits(candidate, TITLE_LENGTH)) ?? plain;
}

/** A sentence for a page author when a document title is out of range, or null. */
export function titleProblem(documentTitle: string): string | null {
  if (fits(documentTitle, TITLE_LENGTH)) return null;
  return `page title "${documentTitle}" is ${documentTitle.length} characters; search results need ${TITLE_LENGTH.min} to ${TITLE_LENGTH.max}. Lengthen or shorten the title so it still says what the page does`;
}

/** A sentence for a page author when a meta description is out of range, or null. */
export function descriptionProblem(description: string): string | null {
  const length = description.trim().length;
  if (fits(description.trim(), DESCRIPTION_LENGTH)) return null;
  return `description is ${length} characters; search snippets need ${DESCRIPTION_LENGTH.min} to ${DESCRIPTION_LENGTH.max}. ${length < DESCRIPTION_LENGTH.min ? 'Say more about what the page does' : 'Cut it down'}`;
}
