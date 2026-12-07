import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'fetch-code-generator',
  category: 'code',
  title: 'Fetch Code Generator',
  description:
    'Fill in a method, URL, headers and body and get JavaScript fetch() code, written with async/await or with .then(), or the same request for Axios or HTTPie.',
  intro:
    'Describe the request once and copy working fetch() code for the browser, Node.js 18 or later, Deno or Bun. JSON bodies become a readable object passed to JSON.stringify, form fields become URLSearchParams, and the status check that fetch leaves out is written in for you.\n\nThe code updates as you type, and notes under it explain anything it had to change: a body dropped from a GET, a Content-Type header added for JSON, or a header that browsers will not let a script set.\n\nThe same form writes the request two other ways: switch Write for to Axios for axios.post() or an axios({ … }) config object, or to HTTPie for an http command quoted for bash and zsh.',
  keywords: [
    'javascript http request',
    'fetch api example',
    'post json javascript',
    'async await fetch',
    'request snippet',
    'rest api call',
    'urlsearchparams',
    'browser request code',
    'http request code generator',
    'api request snippet',
  ],
  related: [
    'code/axios-code-generator',
    'code/httpie-command-generator',
    'code/curl-generator',
    'code/curl-converter',
    'code/http-headers-reference',
    'code/http-status-codes',
  ],
  howItWorks: [
    'The URL is checked and written out the way a browser sends it, with spaces and other unsafe characters escaped.',
    'Headers are read one per line. Repeated names are joined into one value, because a headers object can hold each name only once.',
    'A JSON body is rewritten as a JavaScript object literal with the numbers kept exactly as you typed them; a form body is passed as URLSearchParams so the encoding is done at run time.',
    'Everything happens in this page. Nothing is sent anywhere, including the request you describe.',
  ],
  faq: [
    {
      q: 'Why does the code check response.ok?',
      a: 'fetch only rejects its promise when the request cannot be made at all. A 404 or a 500 still resolves, so without the check an error page would be treated as data. Turn the option off if you handle status codes yourself.',
    },
    {
      q: 'Where can I run the async/await version?',
      a: 'Top-level await works in ES modules, in the browser console, in Deno and in Node.js modules. In an older script, put the lines inside an async function or choose the .then() style.',
    },
    {
      q: 'Why did my Cookie or Host header get a warning?',
      a: 'Browsers protect a fixed list of headers, such as Cookie, Host, Origin and anything starting with Sec-, and silently leave them out of a request a script makes. Node.js and Deno send them, so the code is kept as written.',
    },
    {
      q: 'Does this tool send my request or my token anywhere?',
      a: 'No. It only writes code. Nothing you type leaves the page, and the form is not saved in the address bar, so a token in a header stays out of your history.',
    },
  ],
});
