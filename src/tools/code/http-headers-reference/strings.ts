import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/http-headers-reference', {
  search: 'Search',
  searchPlaceholder: 'cache, cors, cookie, Content-Type…',
  searchHelp: 'Part of a header name, or any word from the descriptions.',
  direction: 'Sent in',
  all: 'All',
  request: 'Requests',
  response: 'Responses',
  formTitle: 'Find a header',
  resultTitle: 'Headers',
  matches: (count: number, total: number) =>
    count === total ? `All ${total} headers.` : `${count} of ${total} headers match.`,
  noMatch: 'No header matches that search.',
  noMatchHint: 'Try part of a name, such as cache or access-control, or a word such as cookie.',
  narrowHint: 'Search for fewer headers to see an example value and the specification of each.',
  headerColumn: 'Header',
  sentInColumn: 'Sent in',
  purposeColumn: 'Purpose',
  purpose: 'Purpose',
  example: 'Example',
  sentIn: 'Sent in',
  defined: 'Defined in',
  convention: 'No specification; a widespread convention',
  inRequest: 'Requests',
  inResponse: 'Responses',
  inBoth: 'Requests and responses',

  pAccept:
    'The media types the client can handle, in order of preference, for content negotiation.',
  pAcceptEncoding: 'The compression formats the client can decode, such as gzip, br and zstd.',
  pAcceptLanguage: 'The human languages the client prefers, used to pick a translation.',
  pAuthorization: 'Credentials for the server, such as a bearer token or Basic user and password.',
  pCacheControl:
    'Caching rules: whether a response may be stored, by whom and for how long; in a request, how fresh an answer must be.',
  pConnection:
    'Options for this connection only, such as close or keep-alive. Forbidden in HTTP/2 and HTTP/3.',
  pContentLength: 'The size of the body in bytes.',
  pContentType:
    'The media type of the body, with parameters such as charset or a multipart boundary.',
  pCookie: 'Cookies the browser stored for this site, sent back with each request.',
  pDate: 'The date and time the message was created.',
  pExpect: 'Asks the server to confirm with 100 Continue before the client sends a large body.',
  pForwarded:
    'The standard way for proxies to record the client address, protocol and host they forwarded.',
  pHost: 'The host name and port the request is for, so one server can serve many sites.',
  pIfMatch: 'Makes a change conditional on the resource still having one of these ETags.',
  pIfModifiedSince: 'Asks for the resource only if it changed after this date; otherwise 304.',
  pIfNoneMatch: 'Asks for the resource only if its ETag differs from these; otherwise 304.',
  pIfRange:
    'Sends the requested range only if the resource is unchanged, otherwise the whole thing.',
  pIfUnmodifiedSince:
    'Makes a change conditional on the resource not having changed since this date.',
  pOrigin: 'The scheme, host and port of the page that started the request, used for CORS checks.',
  pRange: 'Asks for only part of a resource, by byte ranges.',
  pReferer:
    'The address of the page that linked to or requested the resource. The misspelling is part of the standard.',
  pSecFetchSite:
    'Set by the browser: whether the request comes from the same origin, the same site, another site, or the user.',
  pSecFetchMode: 'Set by the browser: the request mode, such as navigate, cors or no-cors.',
  pSecFetchDest:
    'Set by the browser: what the response will be used as, such as document, image or script.',
  pUpgrade: 'Asks to switch the connection to another protocol, such as WebSocket.',
  pUserAgent: 'Identifies the client software and its version.',
  pXForwardedFor:
    'A common, non-standard list of the client and proxy addresses a request passed through.',
  pXForwardedProto:
    'Non-standard: the protocol (http or https) the client used to reach the proxy.',
  pXRequestedWith:
    'Non-standard marker that a script made the request; some frameworks use it to detect AJAX calls.',
  pPriority:
    'How urgent the response is and whether it can be sent bit by bit, as a hint to the server.',
  pAccessControlRequestMethod: 'In a CORS preflight: the method the real request will use.',
  pAccessControlRequestHeaders: 'In a CORS preflight: the headers the real request will send.',
  pAcceptRanges: 'Tells the client that it can ask for byte ranges of this resource.',
  pAccessControlAllowOrigin: 'Which origin may read this response from a script: one origin, or *.',
  pAccessControlAllowMethods:
    'In a preflight answer: the methods allowed for cross-origin requests.',
  pAccessControlAllowHeaders:
    'In a preflight answer: the request headers allowed for cross-origin requests.',
  pAccessControlAllowCredentials:
    'Whether a cross-origin request with cookies may read this response.',
  pAccessControlExposeHeaders:
    'Response headers, beyond the basic ones, that a cross-origin script may read.',
  pAccessControlMaxAge: 'How many seconds a browser may cache the answer to a CORS preflight.',
  pAge: 'How many seconds the response has spent in a shared cache.',
  pAllow: 'The methods the resource supports; required with 405 Method Not Allowed.',
  pAltSvc: 'Advertises another protocol or place to reach the same service, such as HTTP/3.',
  pContentDisposition:
    'Whether to show the body in the page or download it, and under what file name.',
  pContentEncoding: 'The compression applied to the body, which the client must undo.',
  pContentLanguage: 'The language the content is written for.',
  pContentRange: 'Where a partial body fits in the whole resource, and the total size.',
  pContentSecurityPolicy:
    'Limits where a page may load scripts, styles, images and frames from, to block injected code.',
  pCrossOriginOpenerPolicy:
    'Isolates the page from windows it opens or that opened it on other sites.',
  pCrossOriginEmbedderPolicy:
    'Requires every resource the page loads to opt in to being embedded; needed for cross-origin isolation.',
  pCrossOriginResourcePolicy: 'Which sites may embed this resource, such as same-origin only.',
  pETag: 'An identifier for this version of the resource, used for caching and safe updates.',
  pExpires: 'The date after which the response is stale. Cache-Control max-age takes precedence.',
  pLastModified: 'When the resource last changed, used for conditional requests.',
  pLink: 'Links to related resources, such as preload hints or pagination.',
  pLocation: 'Where a redirect points, or where a newly created resource lives.',
  pPermissionsPolicy:
    'Turns browser features such as the camera, location or fullscreen on or off for the page.',
  pReferrerPolicy: 'How much of the page address the browser sends as Referer when leaving it.',
  pRetryAfter: 'How long to wait before trying again, after a 429, a 503 or a redirect.',
  pServer: 'Describes the software that handled the request.',
  pServerTiming: 'Timing figures from the server, shown in the browser’s developer tools.',
  pSetCookie: 'Stores a cookie in the browser, with its lifetime and security attributes.',
  pStrictTransportSecurity: 'Tells the browser to use only https for this site, for a set time.',
  pTransferEncoding: 'How the body is framed on an HTTP/1.1 connection, such as chunked.',
  pVary: 'Which request headers change the response, so caches keep the versions apart.',
  pWWWAuthenticate: 'With 401: the authentication scheme the client must use.',
  pXContentTypeOptions:
    'With nosniff, stops the browser from guessing a type other than Content-Type.',
  pXFrameOptions:
    'Whether the page may be shown inside a frame on another site. Superseded by CSP frame-ancestors.',
});
