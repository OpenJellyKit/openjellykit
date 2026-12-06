import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'http-status-codes',
  category: 'code',
  title: 'HTTP Status Codes',
  description:
    'Look up any standard HTTP status code by number or keyword: what it means, when servers send it, and what usually causes it.',
  intro:
    'A searchable list of 62 standard HTTP status codes, from 100 Continue to 511 Network Authentication Required. Type a number, the first digits of one, a class such as 4xx, or any word, such as redirect, timeout or cookie, and the matching codes appear as you type.\n\nNarrow the search to a dozen codes or fewer and each one opens up: what it means, what it is normally used for, the usual reasons you run into it, and the specification that defines it. Every description is written in plain language for people debugging a real request.',
  keywords: [
    'status code lookup',
    'response codes',
    'error codes',
    '404',
    '500 error',
    'redirect codes',
    'rest api errors',
    'rfc 9110',
  ],
  related: [
    'code/http-headers-reference',
    'code/fetch-code-generator',
    'code/curl-generator',
    'code/url-parser',
    'code/http-client',
  ],
  howItWorks: [
    'A number matches every code that starts with it, so 50 lists 500 to 508. A class such as 4xx lists all of that class.',
    'Words are matched against the name, meaning, typical use and causes of every code; with several words, a code must contain them all.',
    'The class filter narrows any search to one hundred. More than twelve matches are shown as a compact table; twelve or fewer get their full entries.',
    'The list is built into the page, so it works offline and nothing you search for is sent anywhere.',
  ],
  faq: [
    {
      q: 'What is the difference between 401 and 403?',
      a: '401 means the server does not know who you are: credentials are missing or invalid, and sending good ones may help. 403 means it knows and still refuses, so logging in again will not change the answer.',
    },
    {
      q: 'Which redirect code should I use?',
      a: 'For a permanent move use 301, or 308 when the method and body must be kept, as with an API POST. For a temporary one use 302, or 307 to keep the method. After a form submission, 303 sends the browser to a result page with GET.',
    },
    {
      q: 'Why are 499, 520 or 524 missing?',
      a: 'Those are not standard codes. 499 is used by nginx when a client closes the connection, and the 52x codes are specific to Cloudflare. This list holds codes defined in published RFCs, each with the specification that defines it.',
    },
    {
      q: 'What happened to 418 I’m a teapot?',
      a: 'It started as an April Fools’ RFC. HTTP now marks 418 as unused, reserved so that nothing real is assigned to it, though some servers still answer with it for fun or to turn away bots.',
    },
  ],
});
