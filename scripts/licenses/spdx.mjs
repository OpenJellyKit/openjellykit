/**
 * A small reader for SPDX licence expressions as they appear in package.json:
 * `MIT`, `(MIT OR GPL-3.0-or-later)`, `MIT AND Zlib`,
 * `Apache-2.0 WITH LLVM-exception`.
 *
 * It answers one question: given the set of licences the site accepts, can
 * this expression be satisfied, and by electing which of its alternatives?
 */

/** Text of the `license` field in the shapes npm has allowed over the years. */
export function declaredLicense(pkg) {
  const read = (value) => {
    if (typeof value === 'string') return value.trim();
    if (value && typeof value === 'object' && typeof value.type === 'string') {
      return value.type.trim();
    }
    return '';
  };
  const single = read(pkg.license);
  if (single) return single;
  // The long-deprecated `licenses` array meant "any of these".
  if (Array.isArray(pkg.licenses)) {
    const all = pkg.licenses.map(read).filter(Boolean);
    if (all.length === 1) return all[0];
    if (all.length > 1) return `(${all.join(' OR ')})`;
  }
  return '';
}

function tokenize(expression) {
  return expression.match(/\(|\)|[^\s()]+/g) ?? [];
}

/**
 * Parses an expression into a tree of
 * `{ type: 'license', id }`, `{ type: 'and', parts }` or `{ type: 'or', parts }`.
 * Returns null when the text is not a well-formed expression.
 */
export function parseExpression(expression) {
  const tokens = tokenize(expression);
  let position = 0;
  const peek = () => tokens[position];
  const isOperator = (token) => token === 'AND' || token === 'OR' || token === 'WITH';

  function parseLicense() {
    const token = tokens[position];
    if (token === undefined || token === ')' || isOperator(token)) return null;
    if (token === '(') {
      position += 1;
      const inner = parseOr();
      if (!inner || tokens[position] !== ')') return null;
      position += 1;
      return inner;
    }
    position += 1;
    if (!/^[A-Za-z0-9.+-]+$/.test(token)) return null;
    let id = token;
    if (peek() === 'WITH') {
      const exception = tokens[position + 1];
      if (exception === undefined || !/^[A-Za-z0-9.-]+$/.test(exception)) return null;
      position += 2;
      id = `${token} WITH ${exception}`;
    }
    return { type: 'license', id };
  }

  function parseAnd() {
    const parts = [parseLicense()];
    while (peek() === 'AND') {
      position += 1;
      parts.push(parseLicense());
    }
    if (parts.includes(null)) return null;
    return parts.length === 1 ? parts[0] : { type: 'and', parts };
  }

  function parseOr() {
    const parts = [parseAnd()];
    while (peek() === 'OR') {
      position += 1;
      parts.push(parseAnd());
    }
    if (parts.includes(null)) return null;
    return parts.length === 1 ? parts[0] : { type: 'or', parts };
  }

  const tree = parseOr();
  return tree && position === tokens.length ? tree : null;
}

/** Every licence id an expression mentions, in order of appearance. */
export function licenseIds(tree) {
  if (tree.type === 'license') return [tree.id];
  return [...new Set(tree.parts.flatMap(licenseIds))];
}

/**
 * Decides whether `tree` can be satisfied using only licences for which
 * `isAllowed(id)` is true.
 *
 * - `elected`: the licences that would apply. For `A OR B` the first allowed
 *   alternative is elected, so the result does not depend on set ordering.
 * - `rejected`: the ids that are not allowed, when the expression fails.
 */
export function satisfy(tree, isAllowed) {
  if (tree.type === 'license') {
    return isAllowed(tree.id)
      ? { ok: true, elected: [tree.id], rejected: [] }
      : { ok: false, elected: [], rejected: [tree.id] };
  }
  const results = tree.parts.map((part) => satisfy(part, isAllowed));
  if (tree.type === 'or') {
    const chosen = results.find((result) => result.ok);
    if (chosen) return chosen;
    return { ok: false, elected: [], rejected: [...new Set(results.flatMap((r) => r.rejected))] };
  }
  if (results.every((result) => result.ok)) {
    return { ok: true, elected: [...new Set(results.flatMap((r) => r.elected))], rejected: [] };
  }
  return { ok: false, elected: [], rejected: [...new Set(results.flatMap((r) => r.rejected))] };
}
