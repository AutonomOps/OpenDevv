// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * evaluate(expression)
 *
 * Evaluates an arithmetic expression in reverse Polish notation, such as "3 4 + 2 *" (which is 14):
 *   1. Tokens are separated by runs of whitespace (spaces, tabs, newlines); leading and trailing whitespace is ignored.
 *   2. A number token (an optional minus sign, digits, and an optional decimal part, such as "-2.5") is pushed
 *      on the stack. A lone "-" is the minus operator.
 *   3. The operators +, -, * and / pop the top value (b), then the value below it (a), and push a op b,
 *      so "5 2 -" is 3 and "8 2 /" is 4.
 *   4. Dividing by zero throws RangeError('division by zero').
 *   5. Any other token throws SyntaxError('unknown token "<token>"'), for example 'unknown token "x"'.
 *   6. An operator with fewer than two values on the stack throws SyntaxError('not enough operands').
 *   7. Empty or blank input throws SyntaxError('empty expression').
 *   8. More than one value left at the end throws SyntaxError('too many operands'); otherwise the single value
 *      left is the result.
 *   9. Input that is not a string throws a TypeError.
 */
const NUMBER = /^-?\d+(?:\.\d+)?$/;

const OPERATORS = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => {
    if (b === 0) throw new RangeError('division by zero');
    return a / b;
  },
};

export function evaluate(expression) {
  if (typeof expression !== 'string') throw new TypeError('evaluate expects a string');
  const text = expression.trim();
  if (text === '') throw new SyntaxError('empty expression');
  const stack = [];
  for (const token of text.split(/\s+/)) {
    if (NUMBER.test(token)) {
      stack.push(Number(token));
    } else if (Object.hasOwn(OPERATORS, token)) {
      if (stack.length < 2) throw new SyntaxError('not enough operands');
      const a = stack.pop();
      const b = stack.pop();
      stack.push(OPERATORS[token](a, b));
    } else {
      throw new SyntaxError(`unknown token "${token}"`);
    }
  }
  if (stack.length > 1) throw new SyntaxError('too many operands');
  return stack[0];
}
