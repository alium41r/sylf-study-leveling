// A formula from a ```plot fence ("a*x^2 - 2"), read into a small tree and worked out here, so the model's text is never run: no eval, no
// Function, no lookups by a name it wrote. Only numbers, x, pi, e, the plot's own sliders (one letter each), + - * / ^, brackets and a short
// list of functions are understood. Anything else, anything too long, too big or too deeply nested is refused as a whole, and the caller then
// shows the payload as code. Pure, so it is tested without a screen.

export const FORMULA_LIMITS = { chars: 240, nodes: 120, depth: 36 } as const;
export const FORMULA_FUNCTIONS = ["sin", "cos", "tan", "sqrt", "abs", "log", "ln", "exp"] as const;
type FunctionName = (typeof FORMULA_FUNCTIONS)[number];
type Operator = "+" | "-" | "*" | "/" | "^";
export type Formula =
  | { op: "number"; value: number }
  | { op: "name"; name: string }
  | { op: "negate"; arg: Formula }
  | { op: Operator; left: Formula; right: Formula }
  | { op: "call"; fn: FunctionName; arg: Formula };

type Token = { kind: "number"; value: number } | { kind: "word"; word: string } | { kind: "symbol"; symbol: Operator | "(" | ")" };

/** The usual ways a formula is typed, read as one: a minus sign, times and divide signs, π, √(...), and ** for powers. */
const normalize = (source: string) => source.replace(/[−–]/g, "-").replace(/[×·⋅]/g, "*").replace(/÷/g, "/").replace(/π/g, "pi").replace(/√\s*\(/g, "sqrt(").replace(/\*\*/g, "^");

function tokens(source: string): Token[] | null {
  const out: Token[] = [];
  const text = normalize(source);
  for (let at = 0; at < text.length;) {
    const char = text[at]!;
    if (/\s/.test(char)) { at++; continue; }
    // A number, with an exponent when one is written ("1e5"); "2e" alone is 2 times e.
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d{1,3})?/.exec(text.slice(at, at + 32));
    if (number) { out.push({ kind: "number", value: Number(number[0]) }); at += number[0].length; continue; }
    const word = /^[A-Za-z]+/.exec(text.slice(at, at + 16));
    if (word) { out.push({ kind: "word", word: word[0] }); at += word[0].length; continue; }
    if ("+-*/^()".includes(char)) { out.push({ kind: "symbol", symbol: char as Operator | "(" | ")" }); at++; continue; }
    return null;
  }
  return out;
}

const isFunction = (word: string): word is FunctionName => (FORMULA_FUNCTIONS as readonly string[]).includes(word);

/**
 * Reads a formula in `x` and the given one-letter names (the plot's sliders), or returns null. Multiplication may be written out or implied:
 * "2x", "3sin(x)", "2(x+1)" and "ax" (two known names) all read as products. Powers bind before a minus sign: -x^2 is -(x^2).
 */
export function parseFormula(source: string, names: readonly string[] = ["x"]): Formula | null {
  if (typeof source !== "string" || !source.trim() || source.length > FORMULA_LIMITS.chars) return null;
  const list = tokens(source);
  if (!list) return null;
  const known = new Set(names);
  // Case-insensitive lookup for unique slider/axis names (so "Sin(X)" reads as "x", while distinct "M" and "m" stay separate).
  const byLower = new Map<string, string | null>();
  for (const name of names) {
    const low = name.toLowerCase();
    byLower.set(low, byLower.has(low) ? null : name);
  }
  let at = 0;
  let nodes = 0;
  let depth = 0;
  const fail = (): never => { throw new Error("formula"); };
  const node = <T extends Formula>(made: T): T => { if (++nodes > FORMULA_LIMITS.nodes) fail(); return made; };
  const peek = () => list[at];
  const isSymbol = (symbol: string) => { const token = peek(); return token?.kind === "symbol" && token.symbol === symbol; };
  const deeper = <T>(read: () => T): T => { if (++depth > FORMULA_LIMITS.depth) fail(); try { return read(); } finally { depth--; } };
  const resolveAtom = (text: string): Formula | null => {
    const lower = text.toLowerCase();
    if (lower === "pi") return node({ op: "number", value: Math.PI });
    if (known.has(text)) return node({ op: "name", name: text });
    if (text === "e") return node({ op: "number", value: Math.E });
    const folded = byLower.get(lower);
    if (folded) return node({ op: "name", name: folded });
    if (lower === "e") return node({ op: "number", value: Math.E });
    return null;
  };
  /** A word is a function, a constant, a known name, or known names side by side ("ax" or "Mx" is a product). */
  const word = (text: string): Formula => {
    const direct = resolveAtom(text);
    if (direct) return direct;
    const letters = [...text];
    if (letters.length > 1) {
      const parts = letters.map((letter) => resolveAtom(letter));
      if (parts.every((part): part is Formula => part !== null)) {
        return parts.reduce((left, right) => node({ op: "*", left, right }));
      }
    }
    return fail();
  };
  const primary = (): Formula => deeper(() => {
    const token = peek();
    if (!token) return fail();
    at++;
    if (token.kind === "number") return node({ op: "number", value: token.value });
    if (token.kind === "symbol") {
      if (token.symbol !== "(") return fail();
      const inner = sum();
      if (!isSymbol(")")) return fail();
      at++;
      return inner;
    }
    const fn = token.word.toLowerCase();
    if (isFunction(fn)) {
      if (!isSymbol("(")) return fail();
      at++;
      const arg = sum();
      if (!isSymbol(")")) return fail();
      at++;
      return node({ op: "call", fn, arg });
    }
    return word(token.word);
  });
  const power = (): Formula => {
    const base = primary();
    if (!isSymbol("^")) return base;
    at++;
    return node({ op: "^", left: base, right: unary() });
  };
  const unary = (): Formula => deeper(() => {
    if (isSymbol("-")) { at++; return node({ op: "negate", arg: unary() }); }
    if (isSymbol("+")) { at++; return unary(); }
    return power();
  });
  /** Whether the next token can start a factor written straight after another ("2x", "2(x+1)", "x sin(x)"). */
  const startsFactor = () => { const token = peek(); return !!token && (token.kind !== "symbol" || token.symbol === "("); };
  const product = (): Formula => {
    let left = unary();
    for (;;) {
      if (isSymbol("*") || isSymbol("/")) { const op = (peek() as { symbol: "*" | "/" }).symbol; at++; left = node({ op, left, right: unary() }); }
      else if (startsFactor()) left = node({ op: "*", left, right: power() });
      else return left;
    }
  };
  const sum = (): Formula => deeper(() => {
    let left = product();
    while (isSymbol("+") || isSymbol("-")) { const op = (peek() as { symbol: "+" | "-" }).symbol; at++; left = node({ op, left, right: product() }); }
    return left;
  });
  try {
    const formula = sum();
    return at === list.length ? formula : null;
  } catch { return null; }
}

/** The formula's value for these values of its names. Undefined maths (dividing by zero, the root of a negative) is not a number. */
export function evaluateFormula(formula: Formula, scope: Readonly<Record<string, number>>): number {
  switch (formula.op) {
    case "number": return formula.value;
    case "name": return Object.prototype.hasOwnProperty.call(scope, formula.name) ? scope[formula.name]! : Number.NaN;
    case "negate": return -evaluateFormula(formula.arg, scope);
    case "+": return evaluateFormula(formula.left, scope) + evaluateFormula(formula.right, scope);
    case "-": return evaluateFormula(formula.left, scope) - evaluateFormula(formula.right, scope);
    case "*": return evaluateFormula(formula.left, scope) * evaluateFormula(formula.right, scope);
    case "/": return evaluateFormula(formula.left, scope) / evaluateFormula(formula.right, scope);
    case "^": return Math.pow(evaluateFormula(formula.left, scope), evaluateFormula(formula.right, scope));
    case "call": {
      const value = evaluateFormula(formula.arg, scope);
      switch (formula.fn) {
        case "sin": return Math.sin(value);
        case "cos": return Math.cos(value);
        case "tan": return Math.tan(value);
        case "sqrt": return Math.sqrt(value);
        case "abs": return Math.abs(value);
        case "log": return Math.log10(value);
        case "ln": return Math.log(value);
        case "exp": return Math.exp(value);
      }
    }
  }
  return Number.NaN;
}
