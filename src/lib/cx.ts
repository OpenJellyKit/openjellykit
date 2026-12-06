type ClassValue = string | number | false | null | undefined | ClassValue[];

/** Joins class names, skipping falsy values. `cx('a', cond && 'b')`. */
export function cx(...values: ClassValue[]): string {
  const out: string[] = [];
  for (const value of values) {
    if (!value && value !== 0) continue;
    if (Array.isArray(value)) {
      const nested = cx(...value);
      if (nested) out.push(nested);
    } else {
      out.push(String(value));
    }
  }
  return out.join(' ');
}
