/**
 * Safe recursive-descent math expression parser and evaluator.
 * Zero eval / Function usage; shared between Node.js validator and browser player.
 *
 * Supported syntax:
 *   - Numbers: 42, 3.14, .5, 1e-3
 *   - Operators: + - * / ^ (right-associative power), unary + / -
 *   - Parentheses: ( ... )
 *   - Variables & parameters: x, t, n, a, x1, omega, phi, ...
 *   - Constants: pi, e, PI, E
 *   - Functions: sin, cos, tan, asin, acos, atan, sinh, cosh, tanh,
 *                sqrt, cbrt, abs, ln, lg, log(a, x) or log(x), exp,
 *                floor, ceil, round, sign, min, max, pow
 *   - Safe implicit multiplication: 2x, 2(x+1), (x-1)(x+1), 2sin(x), 2pi
 */

const CONSTANTS = Object.freeze({
  pi: Math.PI,
  PI: Math.PI,
  e: Math.E,
  E: Math.E,
});

const FUNCTIONS = Object.freeze({
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  sinh: (x) => Math.sinh(x),
  cosh: (x) => Math.cosh(x),
  tanh: (x) => Math.tanh(x),
  sqrt: (x) => Math.sqrt(x),
  cbrt: (x) => Math.cbrt(x),
  abs: (x) => Math.abs(x),
  ln: (x) => Math.log(x),
  lg: (x) => Math.log10(x),
  log: (a, b) => (b === undefined ? Math.log10(a) : Math.log(b) / Math.log(a)),
  exp: (x) => Math.exp(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  sign: (x) => Math.sign(x),
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  pow: (a, b) => Math.pow(a, b),
});

const FUNC_ARITY = Object.freeze({
  sin: [1, 1], cos: [1, 1], tan: [1, 1],
  asin: [1, 1], acos: [1, 1], atan: [1, 1],
  sinh: [1, 1], cosh: [1, 1], tanh: [1, 1],
  sqrt: [1, 1], cbrt: [1, 1], abs: [1, 1],
  ln: [1, 1], lg: [1, 1], log: [1, 2],
  exp: [1, 1], floor: [1, 1], ceil: [1, 1],
  round: [1, 1], sign: [1, 1],
  min: [1, 8], max: [1, 8], pow: [2, 2],
});

const MAX_EXPR_LENGTH = 500;
const MAX_AST_DEPTH = 48;

export function tokenize(input) {
  if (typeof input !== 'string') {
    throw new Error('表达式必须是字符串');
  }
  const src = input.trim();
  if (!src) throw new Error('表达式不能为空');
  if (src.length > MAX_EXPR_LENGTH) {
    throw new Error(`表达式长度超过上限 (${MAX_EXPR_LENGTH})`);
  }

  const raw = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    // Number: digits or .digits with optional scientific notation
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const start = i;
      let dot = false;
      while (i < src.length && (/[0-9]/.test(src[i]) || (!dot && src[i] === '.'))) {
        if (src[i] === '.') dot = true;
        i++;
      }
      if ((src[i] === 'e' || src[i] === 'E') && /[+\-0-9]/.test(src[i + 1] || '')) {
        const expStart = i;
        i++;
        if (src[i] === '+' || src[i] === '-') i++;
        if (/[0-9]/.test(src[i] || '')) {
          while (i < src.length && /[0-9]/.test(src[i])) i++;
        } else {
          i = expStart;
        }
      }
      const num = Number(src.slice(start, i));
      if (!Number.isFinite(num)) throw new Error(`无效数字: ${src.slice(start, i)}`);
      raw.push({ type: 'num', value: num, pos: start });
      continue;
    }
    // Identifier: letters / underscore followed by letters / digits / underscore
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) i++;
      const name = src.slice(start, i);
      raw.push({ type: 'id', value: name, pos: start });
      continue;
    }
    // Unicode helpers mapped cleanly
    if (ch === 'π') {
      raw.push({ type: 'id', value: 'pi', pos: i });
      i++;
      continue;
    }
    if (ch === '×' || ch === '·') {
      raw.push({ type: 'op', value: '*', pos: i });
      i++;
      continue;
    }
    if (ch === '÷') {
      raw.push({ type: 'op', value: '/', pos: i });
      i++;
      continue;
    }
    if (ch === '−') {
      raw.push({ type: 'op', value: '-', pos: i });
      i++;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      raw.push({ type: 'op', value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      raw.push({ type: ch, value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === ',') {
      raw.push({ type: 'comma', value: ',', pos: i });
      i++;
      continue;
    }
    throw new Error(`位置 ${i + 1} 出现非法字符 "${ch}"`);
  }

  // Insert implicit multiplication tokens where unambiguous:
  //   num followed by id or '('  -> 2x, 2sin(x), 2(x+1)
  //   ')' followed by num, id, or '(' -> (x+1)(x-1), (x+1)x
  //   single-letter id followed by '(' -> a(x+1), x(x-1)
  //   (Multi-letter unknown ids followed by '(' like foo(x) are left intact so parser rejects unknown function)
  const tokens = [];
  for (let k = 0; k < raw.length; k++) {
    const cur = raw[k];
    const prev = tokens[tokens.length - 1];
    if (prev) {
      const isKnownFn = prev.type === 'id' && Object.prototype.hasOwnProperty.call(FUNCTIONS, prev.value);
      const isSingleLetterVar = prev.type === 'id' && prev.value.length === 1 && !isKnownFn;
      const isMultiLetterVar = prev.type === 'id' && prev.value.length > 1 && !isKnownFn;
      const shouldMul =
        (prev.type === 'num' && (cur.type === 'id' || cur.type === '(')) ||
        (prev.type === ')' && (cur.type === 'num' || cur.type === 'id' || cur.type === '(')) ||
        (isSingleLetterVar && (cur.type === 'id' || cur.type === '(')) ||
        (isMultiLetterVar && cur.type === 'id');
      if (shouldMul) {
        tokens.push({ type: 'op', value: '*', pos: cur.pos, implicit: true });
      }
    }
    tokens.push(cur);
  }
  return tokens;
}

export function parseExpr(input) {
  const tokens = tokenize(input);
  let idx = 0;
  const vars = new Set();

  const peek = () => tokens[idx];
  const consume = () => tokens[idx++];

  function parseAdd(depth) {
    if (depth > MAX_AST_DEPTH) throw new Error('表达式嵌套层数过深');
    let left = parseMul(depth + 1);
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMul(depth + 1);
      left = { type: 'bin', op, left, right };
    }
    return left;
  }

  function parseMul(depth) {
    if (depth > MAX_AST_DEPTH) throw new Error('表达式嵌套层数过深');
    let left = parseUnary(depth + 1);
    while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary(depth + 1);
      left = { type: 'bin', op, left, right };
    }
    return left;
  }

  function parseUnary(depth) {
    if (depth > MAX_AST_DEPTH) throw new Error('表达式嵌套层数过深');
    if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const arg = parseUnary(depth + 1);
      return op === '-' ? { type: 'neg', arg } : arg;
    }
    return parsePow(depth + 1);
  }

  function parsePow(depth) {
    if (depth > MAX_AST_DEPTH) throw new Error('表达式嵌套层数过深');
    const base = parsePrimary(depth + 1);
    if (peek() && peek().type === 'op' && peek().value === '^') {
      consume();
      // Right-associative and allows unary minus in exponent: e^(-x), 2^-x
      const exp = parseUnary(depth + 1);
      return { type: 'bin', op: '^', left: base, right: exp };
    }
    return base;
  }

  function parsePrimary(depth) {
    if (depth > MAX_AST_DEPTH) throw new Error('表达式嵌套层数过深');
    const tok = peek();
    if (!tok) throw new Error('表达式意外结束');

    if (tok.type === 'num') {
      consume();
      return { type: 'num', value: tok.value };
    }

    if (tok.type === 'id') {
      consume();
      if (peek() && peek().type === '(') {
        if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, tok.value)) {
          throw new Error(`不支持的函数 "${tok.value}"`);
        }
        consume(); // '('
        const args = [];
        if (peek() && peek().type !== ')') {
          args.push(parseAdd(depth + 1));
          while (peek() && peek().type === 'comma') {
            consume();
            args.push(parseAdd(depth + 1));
          }
        }
        if (!peek() || peek().type !== ')') {
          throw new Error(`函数 ${tok.value}(...) 缺少右括号 ")"`);
        }
        consume(); // ')'
        const [minA, maxA] = FUNC_ARITY[tok.value];
        if (args.length < minA || args.length > maxA) {
          throw new Error(`函数 ${tok.value} 参数个数错误（期望 ${minA}–${maxA} 个，实际 ${args.length} 个）`);
        }
        return { type: 'call', name: tok.value, args };
      }
      if (Object.prototype.hasOwnProperty.call(FUNCTIONS, tok.value)) {
        throw new Error(`函数 "${tok.value}" 后缺少括号，例如 ${tok.value}(x)`);
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, tok.value)) {
        return { type: 'num', value: CONSTANTS[tok.value] };
      }
      vars.add(tok.value);
      return { type: 'var', name: tok.value };
    }

    if (tok.type === '(') {
      consume();
      const expr = parseAdd(depth + 1);
      if (!peek() || peek().type !== ')') {
        throw new Error('缺少右括号 ")"');
      }
      consume();
      return expr;
    }

    throw new Error(`位置 ${tok.pos + 1} 出现意外符号 "${tok.value}"`);
  }

  const ast = parseAdd(0);
  if (idx < tokens.length) {
    throw new Error(`位置 ${tokens[idx].pos + 1} 出现多余符号 "${tokens[idx].value}"`);
  }
  return { ast, vars: Array.from(vars) };
}

function evalAst(node, scope) {
  switch (node.type) {
    case 'num':
      return node.value;
    case 'var': {
      const v = scope[node.name];
      return typeof v === 'number' ? v : NaN;
    }
    case 'neg':
      return -evalAst(node.arg, scope);
    case 'bin': {
      const l = evalAst(node.left, scope);
      const r = evalAst(node.right, scope);
      switch (node.op) {
        case '+': return l + r;
        case '-': return l - r;
        case '*': return l * r;
        case '/': return r === 0 ? NaN : l / r;
        case '^': return Math.pow(l, r);
        default: return NaN;
      }
    }
    case 'call': {
      const fn = FUNCTIONS[node.name];
      const vals = node.args.map((a) => evalAst(a, scope));
      return fn(...vals);
    }
    default:
      return NaN;
  }
}

export function compileExpr(input) {
  const { ast, vars } = parseExpr(input);
  const fn = (scope = {}) => {
    try {
      const val = evalAst(ast, scope);
      return Number.isFinite(val) ? val : NaN;
    } catch {
      return NaN;
    }
  };
  fn.source = input;
  fn.vars = vars;
  fn.ast = ast;
  return fn;
}

export function tryCompileExpr(input) {
  try {
    const fn = compileExpr(input);
    return { ok: true, fn, vars: fn.vars };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const ALLOWED_FUNCTIONS = Object.keys(FUNCTIONS);
export const ALLOWED_CONSTANTS = Object.keys(CONSTANTS);
