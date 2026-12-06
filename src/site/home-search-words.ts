import { s } from '@/strings/site/home-search';

/** What the home search field says. Built on the server and passed as props. */
export type HomeSearchWords = {
  label: string;
  placeholder: string;
  matchingTools: string;
  clear: string;
  couldNotLoad: string;
};

/**
 * The words of the home search field, for the pages that render it. They travel as props so
 * that the strings table stays out of the page's script (see docs/ARCHITECTURE.md, "Page
 * weight"), as the header's and the palette's words do.
 */
export function homeSearchWords(toolCount: number): HomeSearchWords {
  return {
    label: s.searchTools(toolCount),
    placeholder: s.whatDoYouNeedTo,
    matchingTools: s.matchingTools,
    clear: s.clearSearch,
    couldNotLoad: s.searchCouldNotLoad,
  };
}

/** How the home search field is drawn: class names, built on the server like its words. */
export type HomeSearchLook = {
  box: string;
  input: string;
  clear: string;
  /** The notice that stands in for the results when their code could not load. */
  unavailable: string;
  notice: string;
};

/**
 * The look of the home search field. Passed as props for the reason its words
 * are: a class name the server writes into the HTML is not in any script.
 */
export const HOME_SEARCH_LOOK: HomeSearchLook = {
  box: 'relative flex h-14 items-center gap-3 rounded-lg border border-field bg-canvas pr-1.5 pl-4 inset-shadow-well transition-colors duration-(--motion-quick) focus-within:border-accent focus-within:bg-surface focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent hover:border-ink-soft',
  input:
    'h-full min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-faint focus-visible:outline-none sm:text-lg',
  clear:
    'flex size-11 shrink-0 items-center justify-center rounded-md text-ink-faint hover:text-ink [&>svg]:size-4',
  unavailable:
    'absolute inset-x-0 top-full z-20 mt-3 rounded-xl border border-line-strong bg-surface text-left shadow-pop',
  notice: 'px-4 py-6 text-center text-sm text-danger',
};

/** The field's leading icon sits in this, so the field itself carries no class for it. */
export const HOME_SEARCH_ICON_CLASS = 'flex shrink-0 text-ink-faint [&>svg]:size-5';
