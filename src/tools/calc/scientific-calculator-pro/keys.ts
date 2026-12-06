import { code } from '@/lib/strings';

/** Keys that append to the expression: what the key shows and what it types. Names, not words. */
export const KEYS: readonly { label: string; text: string }[] = [
  { label: code`sin`, text: code`sin(` },
  { label: code`cos`, text: code`cos(` },
  { label: code`tan`, text: code`tan(` },
  { label: code`asin`, text: code`asin(` },
  { label: code`acos`, text: code`acos(` },
  { label: code`atan`, text: code`atan(` },
  { label: code`sinh`, text: code`sinh(` },
  { label: code`cosh`, text: code`cosh(` },
  { label: code`tanh`, text: code`tanh(` },
  { label: code`asinh`, text: code`asinh(` },
  { label: code`acosh`, text: code`acosh(` },
  { label: code`atanh`, text: code`atanh(` },
  { label: code`nCr`, text: code`nCr(` },
  { label: code`nPr`, text: code`nPr(` },
  { label: code`n!`, text: code`!` },
  { label: code`√`, text: code`√(` },
  { label: code`xʸ`, text: code`^` },
  { label: code`ln`, text: code`ln(` },
  { label: code`log`, text: code`log(` },
  { label: code`π`, text: code`π` },
  { label: code`e`, text: code`e` },
  { label: code`mod`, text: code` mod ` },
  { label: code`(`, text: code`(` },
  { label: code`)`, text: code`)` },
];
