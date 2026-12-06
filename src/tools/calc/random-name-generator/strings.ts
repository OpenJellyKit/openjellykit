import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/random-name-generator', {
  noun: 'name',
  kind: 'Make',
  full: 'Full names',
  first: 'First names',
  last: 'Surnames',
  username: 'Usernames',
  length: 'Length',
  short: 'Short',
  medium: 'Medium',
  long: 'Long',
  separator: 'Join username parts with',
  nothing: 'Nothing',
  dot: 'Dot',
  underscore: 'Underscore',
  digits: 'Add digits',
  digitsHelp: 'Ends each username with 2 to 4 digits, as sign-up forms often need.',
  fullName: (first: string, last: string) => `${first} ${last}`,
  madeUp:
    'Built from random syllables, so these are invented names. Now and then one may match a real name or word by chance.',
});
