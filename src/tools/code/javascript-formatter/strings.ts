import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/javascript-formatter', {
  language: 'Language',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  languageHelp: 'Both read JSX. Choose TypeScript for type annotations, interfaces and TSX.',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tabs: 'Tabs',
  printWidth: 'Line width',
  printWidthHelp: 'The length Prettier aims to keep lines within. Long strings are never split.',
  quotes: 'Quotes',
  double: 'Double',
  single: 'Single',
  trailingComma: 'Trailing commas',
  commaAll: 'All',
  commaEs5: 'ES5',
  commaNone: 'None',
  trailingCommaHelp:
    'ES5 keeps them only in arrays and objects, for very old browsers. None removes them.',
  semicolons: 'Semicolons',
  arrowParens: 'Parentheses around a single arrow parameter',
  arrowParensHelp: 'On: (x) => x. Off: x => x.',
  inputLabel: 'Code',
  inputPlaceholder: 'Paste JavaScript or TypeScript here, or drop a .js or .ts file',
  outputLabel: 'Result',
  sample: `import {useState} from 'react'
// A small counter component, written in a hurry
export default function Counter({start=0,step=1,label}){const [count,setCount]=useState(start)
const inc=()=>setCount(c=>c+step);const reset=()=>setCount(start)
if(count>100){console.warn("Counter passed 100: "+label)}
return <div className="counter"><span aria-live="polite">{label}: {count}</span><button onClick={inc}>Add {step}</button><button onClick={reset} disabled={count===start}>Reset</button></div>}`,
});
