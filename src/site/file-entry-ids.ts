/**
 * Ids of the elements FileEntry renders on the server and the file layer wires up.
 * In a module of their own because a server component cannot read a value out
 * of a client module.
 */
export const DROP_SURFACE_ID = 'file-drop';
/** Where the file layer shows the header's "files ready" chip. */
export const FILE_TRAY_ID = 'file-tray';

/*
 * The home page answers in place: under its hero is one area where the tools
 * for a typed query and the tools for a given file both appear. The two are
 * drawn by code that loads separately, so each finds its place by id.
 */
/** The hero's search field. */
export const HOME_SEARCH_ID = 'home-search';
/** Where the tools for a typed query are listed. */
export const SEARCH_ANSWER_ID = 'search-answer';
/** Where a file is answered. A page that has this element gets no dialog. */
export const FILE_ANSWER_ID = 'file-answer';
/** Sent on `window` when a file is answered in place, so the query makes way for it. */
export const FILE_ANSWER_EVENT = 'site:file-answer';
