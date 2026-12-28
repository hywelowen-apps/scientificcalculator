/** Parses and works out an expression, following the order of operations in the README. */

export type Unit = "Deg" | "Rad" | "Gra";
export type Letter = "A" | "B" | "C" | "D" | "E" | "F" | "X" | "Y" | "M";
export const LETTERS: readonly Letter[] = ["A", "B", "C", "D", "E", "F", "X", "Y", "M"];
/** `f` is the exact fraction, when there is one. Whole numbers have a denominator of 1. */
export interface Value { v: number; f?: [number, number]; dms?: boolean }
export interface Context { unit: Unit; ans: Value; vars: Record<Letter, Value>; random?: () => number }
export type ErrorKind = "Math" | "Syntax" | "Stack";

export class CalcError extends Error {
  kind: ErrorKind;
  /** Which token the cursor should go to. */
  at: number;
  constructor(kind: ErrorKind, at: number) { super(`${kind} ERROR`); this.kind = kind; this.at = at; }
}

/** One token is one key press, and is shown as this text. */
export const TEXT: Record<string, string> = {
  "*": "×", "/": "÷", "-": "-", neg: "₋", E: "ᴇ", frac: "⌟", sq: "²", cu: "³", inv: "⁻", xrt: "ˣ√", sqrt: "√", cbrt: "³√",
  log: "log ", ln: "ln ", abs: "Abs ", logb: "log(", pow10: "10^", exp: "e^", sin: "sin ", cos: "cos ", tan: "tan ",
  asin: "sin⁻ ", acos: "cos⁻ ", atan: "tan⁻ ", sinh: "sinh ", cosh: "cosh ", tanh: "tanh ",
  asinh: "sinh⁻ ", acosh: "cosh⁻ ", atanh: "tanh⁻ ", npr: "ᴘ", ncr: "ᴄ", pi: "π", ce: "e", Ran: "Ran#",
  dms: "°", ud: "ᵈ", ur: "ʳ", ug: "ᵍ", vE: "E",
};
/** Variables are v + letter, because "E" on its own is the ×10ˣ key. */
export const textOf = (t: string) => TEXT[t] ?? (/^v[A-Z]$/.test(t) ? t[1]! : t.startsWith(">") ? `→${t[1]}` : t);

export const PREFIX: ReadonlySet<string> = new Set(["neg", "abs", "sqrt", "cbrt", "log", "ln", "pow10", "exp", "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh"]);
export const POSTFIX: ReadonlySet<string> = new Set(["sq", "cu", "inv", "!", "ud", "ur", "ug"]);
export const isDigit = (t: string | undefined) => t !== undefined && /^[0-9.]$/.test(t);
export const isName = (t: string | undefined) => t !== undefined && (t === "pi" || t === "ce" || t === "Ans" || t === "Ran" || /^v[A-Z]$/.test(t));

const gcd = (a: number, b: number): number => { while (b) [a, b] = [b, a % b]; return a; };
/** Rounds away binary noise, so that 0.1 + 0.2 is 0.3. Values with no short decimal, such as √2, keep every digit. */
function tidy(x: number): number {
  if (x === 0) return 0;
  const [m, e] = x.toExponential(14).split("e") as [string, string];
  return /\.\d{0,11}0{3,}$/.test(m) ? Number(`${m}e${e}`) : x;
}

export function num(v: number): Value {
  if (Number.isNaN(v) || Math.abs(v) >= 1e100) throw new CalcError("Math", -1);
  v = Math.abs(v) < 1e-99 ? 0 : tidy(v);
  return Number.isInteger(v) && Math.abs(v) < 1e10 ? { v, f: [v, 1] } : { v };
}
export function fraction(n: number, d: number): Value {
  if (d === 0) throw new CalcError("Math", -1);
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) return num(n / d);
  const g = gcd(Math.abs(n), Math.abs(d)) * Math.sign(d);
  n = n / g || 0; d /= g;
  return Math.abs(n) < 1e10 && d < 1e10 ? { v: tidy(n / d), f: [n, d] } : num(n / d);
}
const isFraction = (a: Value) => a.f !== undefined && a.f[1] !== 1;

export function add(a: Value, b: Value, sign = 1): Value {
  const dms = a.dms || b.dms;
  let r: Value;
  if (a.f && b.f) r = fraction(a.f[0] * b.f[1] + sign * b.f[0] * a.f[1], a.f[1] * b.f[1]);
  else {
    // Keep only the digits that the larger number could hold, so that 100.1 - 100 - 0.1 is 0.
    const places = 14 - Math.floor(Math.log10(Math.max(Math.abs(a.v), Math.abs(b.v)) || 1));
    const sum = a.v + sign * b.v;
    r = num(places >= 0 && places <= 100 ? Number(sum.toFixed(places)) : sum);
  }
  return dms ? { ...r, dms } : r;
}
function mul(a: Value, b: Value): Value {
  const r = a.f && b.f ? fraction(a.f[0] * b.f[0], a.f[1] * b.f[1]) : num(a.v * b.v);
  return a.dms || b.dms ? { ...r, dms: true } : r;
}
function div(a: Value, b: Value): Value {
  if (b.v === 0) throw new CalcError("Math", -1);
  // 1 ÷ 3 is a decimal, but anything divided by a fraction stays a fraction.
  const r = a.f && b.f && (isFraction(a) || isFraction(b)) ? fraction(a.f[0] * b.f[1], a.f[1] * b.f[0]) : num(a.v / b.v);
  return a.dms && !b.dms ? { ...r, dms: true } : r;
}

const DEGREES: Record<Unit, number> = { Deg: 1, Rad: 180 / Math.PI, Gra: 0.9 };
const TRIG_LIMIT: Record<Unit, number> = { Deg: 4.5e10, Rad: 785398163.4, Gra: 5e10 };
/** The angle in degrees, exact at the multiples of 90° where a result is 0 or undefined. */
function degrees(x: number, unit: Unit): number {
  if (Math.abs(x) >= TRIG_LIMIT[unit]) throw new CalcError("Math", -1);
  if (unit === "Deg") return x % 360;
  if (unit === "Gra") return tidy((x % 400) * 0.9);
  const quarters = x / (Math.PI / 2), whole = Math.round(quarters);
  return whole !== 0 && Math.abs(quarters - whole) < 1e-14 * Math.abs(whole) ? (whole % 4) * 90 : (x % (2 * Math.PI)) * DEGREES.Rad;
}
const sinOf = (d: number) => (d % 180 === 0 ? 0 : Math.sin((d * Math.PI) / 180));
const cosOf = (d: number) => ((d - 90) % 180 === 0 ? 0 : Math.cos((d * Math.PI) / 180));
const angle = (radians: number, unit: Unit) => (unit === "Rad" ? radians : (radians * 180) / Math.PI / DEGREES[unit]);

function power(x: number, y: number): number {
  if (x === 0 && y <= 0) throw new CalcError("Math", -1);
  if (x < 0 && !Number.isInteger(y)) {
    const root = Math.round(1 / y);
    if (root % 2 === 0 || Math.abs(1 / y - root) > 1e-12 * Math.abs(root)) throw new CalcError("Math", -1);
    return -Math.pow(-x, y);
  }
  return Math.pow(x, y);
}
function choose(n: number, r: number, ordered: boolean): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n || n >= 1e10) throw new CalcError("Math", -1);
  const terms = ordered ? r : Math.min(r, n - r);
  let out = 1;
  for (let i = 1; i <= terms; i++) {
    out *= n - terms + i;
    if (!ordered) out /= i;
    if (out >= 1e100) throw new CalcError("Math", -1);
  }
  return out;
}

function applyPrefix(name: string, a: Value, unit: Unit): Value {
  const x = a.v;
  switch (name) {
    case "neg": return { ...a, v: -x || 0, ...(a.f && { f: [-a.f[0] || 0, a.f[1]] as [number, number] }) };
    case "abs": return x < 0 ? applyPrefix("neg", a, unit) : a;
    case "sqrt": return num(Math.sqrt(x));
    case "cbrt": return num(Math.cbrt(x));
    case "log": return num(x > 0 ? Math.log10(x) : NaN);
    case "ln": return num(x > 0 ? Math.log(x) : NaN);
    case "pow10": return num(Math.pow(10, x));
    case "exp": return num(Math.exp(x));
    case "sin": return num(sinOf(degrees(x, unit)));
    case "cos": return num(cosOf(degrees(x, unit)));
    case "tan": { const d = degrees(x, unit), c = cosOf(d); return num(c === 0 ? NaN : sinOf(d) === 0 ? 0 : Math.tan((d * Math.PI) / 180)); }
    case "asin": return num(angle(Math.asin(x), unit));
    case "acos": return num(angle(Math.acos(x), unit));
    case "atan": return num(angle(Math.atan(x), unit));
    case "sinh": return num(Math.sinh(x));
    case "cosh": return num(Math.cosh(x));
    case "tanh": return num(Math.tanh(x));
    case "asinh": return num(Math.asinh(x));
    case "acosh": return num(Math.acosh(x));
    default: return num(Math.atanh(x));
  }
}
function applyPostfix(name: string, a: Value, unit: Unit): Value {
  switch (name) {
    case "sq": return mul(a, a);
    case "cu": return mul(mul(a, a), a);
    case "inv": return div({ v: 1, f: [1, 1] }, a);
    case "!": {
      if (!Number.isInteger(a.v) || a.v < 0 || a.v > 69) throw new CalcError("Math", -1);
      let out = 1;
      for (let i = 2; i <= a.v; i++) out *= i;
      return num(out);
    }
    default: {
      const from: Unit = name === "ud" ? "Deg" : name === "ur" ? "Rad" : "Gra";
      return from === unit ? a : num((a.v * DEGREES[from]) / DEGREES[unit]);
    }
  }
}

interface Binary { op: string; a: Value; b: Value }

class Parser {
  i = 0;
  depth = 0;
  /** The last + - × ÷ worked out outside brackets, which is the one that % acts on. */
  top: Binary | undefined;
  t: readonly string[];
  c: Context;
  constructor(t: readonly string[], c: Context) { this.t = t; this.c = c; }

  get next() { return this.t[this.i]; }
  syntax(): never { throw new CalcError("Syntax", this.i); }
  /** Puts the position on errors from the arithmetic. */
  at<T>(index: number, work: () => T): T {
    try { return work(); } catch (e) {
      if (e instanceof CalcError && e.at < 0) e.at = index;
      throw e;
    }
  }
  nest<T>(work: () => T): T {
    if (++this.depth > 24) throw new CalcError("Stack", this.i);
    const out = work();
    this.depth--;
    return out;
  }
  binary(level: () => Value, ops: Record<string, (a: Value, b: Value) => Value>): Value {
    let a = level();
    while (this.next !== undefined && Object.hasOwn(ops, this.next)) {
      const op = this.next, at = this.i++, b = level(), left = a;
      a = this.at(at, () => ops[op]!(left, b));
      if (this.depth === 0) this.top = { op, a: left, b };
    }
    return a;
  }

  sum(): Value { return this.binary(() => this.product(), { "+": add, "-": (a, b) => add(a, b, -1) }); }
  product(): Value { return this.binary(() => this.permutation(), { "*": mul, "/": div }); }
  permutation(): Value {
    let a = this.beforeFunction();
    while (this.next === "npr" || this.next === "ncr") {
      const ordered = this.next === "npr", at = this.i++, b = this.beforeFunction(), left = a;
      a = this.at(at, () => num(choose(left.v, b.v, ordered)));
    }
    return a;
  }
  /** 2√3 and 2(3+4) */
  beforeFunction(): Value {
    let a = this.prefix();
    while (this.next !== undefined && this.next !== "neg" && (PREFIX.has(this.next) || this.next === "(" || this.next === "logb" || isName(this.next))) {
      const at = this.i, b = this.prefix(), left = a;
      a = this.at(at, () => mul(left, b));
    }
    return a;
  }
  prefix(): Value {
    const name = this.next;
    if (name === undefined || !PREFIX.has(name)) return this.beforeName();
    const at = this.i++;
    const a = this.nest(() => this.prefix());
    return this.at(at, () => applyPrefix(name, a, this.c.unit));
  }
  /** 2π and 5A */
  beforeName(): Value {
    let a = this.fraction();
    while (isName(this.next)) {
      const at = this.i, b = this.fraction(), left = a;
      a = this.at(at, () => mul(left, b));
    }
    return a;
  }
  /** After an operator that binds tightly, a function such as (-) or √ still starts a value: 2^(-)3. */
  tight(level: () => Value): Value { return this.next !== undefined && PREFIX.has(this.next) ? this.prefix() : level(); }
  fraction(): Value {
    const start = this.i, parts = [this.power()];
    while (this.next === "frac") {
      if (parts.length === 3) this.syntax();
      this.i++;
      parts.push(this.tight(() => this.power()));
    }
    if (parts.length === 1) return parts[0]!;
    return this.at(start, () => {
      const [n, d] = parts.slice(-2) as [Value, Value];
      const part = n.f && d.f ? fraction(n.f[0] * d.f[1], n.f[1] * d.f[0]) : div(n, d);
      return parts.length === 2 ? part : add(parts[0]!, part, parts[0]!.v < 0 ? -1 : 1);
    });
  }
  power(): Value {
    let a = this.postfix();
    while (this.next === "^" || this.next === "xrt") {
      const root = this.next === "xrt", at = this.i++, b = this.tight(() => this.postfix()), left = a;
      a = this.at(at, () => {
        if (!root) return num(power(left.v, b.v));
        if (left.v === 0) throw new CalcError("Math", -1);
        return num(power(b.v, 1 / left.v));
      });
    }
    return a;
  }
  postfix(): Value {
    let a = this.primary();
    while (this.next !== undefined && POSTFIX.has(this.next)) {
      const name = this.next, at = this.i++, x = a;
      a = this.at(at, () => applyPostfix(name, x, this.c.unit));
    }
    if (isDigit(this.next)) this.syntax();
    return a;
  }
  primary(): Value {
    const t = this.next;
    if (isDigit(t)) return this.number();
    if (t === undefined) this.syntax();
    if (t === "(") {
      this.i++;
      const a = this.nest(() => this.sum());
      this.close();
      return a;
    }
    if (t === "logb") {
      const at = this.i++, base = this.nest(() => this.sum());
      if (this.next !== ",") this.syntax();
      this.i++;
      const a = this.nest(() => this.sum());
      this.close();
      return this.at(at, () => num(base.v > 0 && base.v !== 1 && a.v > 0 ? Math.log(a.v) / Math.log(base.v) : NaN));
    }
    if (!isName(t)) this.syntax();
    this.i++;
    if (t === "pi") return { v: Math.PI };
    if (t === "ce") return { v: Math.E };
    if (t === "Ans") return this.c.ans;
    if (t === "Ran") return num(Math.floor((this.c.random ?? Math.random)() * 1000) / 1000);
    return this.c.vars[t[1] as Letter];
  }
  /** Closing brackets can be left out at the end. */
  close() { if (this.next === ")") this.i++; else if (this.next !== undefined) this.syntax(); }

  number(): Value {
    const start = this.i, first = this.literal();
    if (this.next !== "dms") return first;
    this.i++;
    const parts = [first.v];
    while (parts.length < 3 && isDigit(this.next)) {
      parts.push(this.literal().v);
      if (this.next !== "dms") this.syntax();
      this.i++;
    }
    return this.at(start, () => ({ ...num(parts[0]! + (parts[1] ?? 0) / 60 + (parts[2] ?? 0) / 3600), dms: true }));
  }
  literal(): Value {
    const start = this.i;
    let s = "";
    while (isDigit(this.next)) {
      if (this.next === "." && s.includes(".")) this.syntax();
      s += this.t[this.i++];
    }
    if (this.next === "E") {
      this.i++;
      s = s === "." ? "0" : s;
      s += "e";
      if (this.t[this.i] === "neg" || this.t[this.i] === "-") { s += "-"; this.i++; } else if (this.t[this.i] === "+") this.i++;
      const digits = this.i;
      while (isDigit(this.t[this.i]) && this.t[this.i] !== ".") s += this.t[this.i++];
      if (this.i === digits || this.i - digits > 2) this.syntax();
    }
    return this.at(start, () => num(s === "." ? 0 : Number(s)));
  }
}

export interface Outcome {
  value: Value;
  /** Variables to change. */
  set: Partial<Record<Letter, Value>>;
  /** True after A×B%, when + or - can follow to add or take off that percentage. */
  markup: boolean;
}

function convert(t: readonly string[], c: Context): Outcome {
  const p = new Parser(t, c), polar = t[0] === "Pol(";
  p.i = 1;
  const a = p.nest(() => p.sum());
  if (p.next !== ",") p.syntax();
  p.i++;
  const b = p.nest(() => p.sum());
  p.close();
  if (p.next !== undefined) p.syntax();
  return p.at(0, () => {
    const d = polar ? 0 : degrees(b.v, c.unit);
    if (!polar && a.v < 0) throw new CalcError("Math", -1);
    const E = num(polar ? Math.hypot(a.v, b.v) : a.v * cosOf(d));
    const F = num(polar ? angle(Math.atan2(b.v, a.v), c.unit) : a.v * sinOf(d));
    return { value: E, set: { E, F }, markup: false };
  });
}

/** Works out a whole input, which may end with what to do with it: %, M+, M- or a store such as ">A". */
export function run(tokens: readonly string[], c: Context): Outcome {
  let t = tokens;
  const last = t.at(-1) ?? "";
  if (last === "M+" || last === "M-" || /^>[A-Z]$/.test(last)) {
    const out = run(t.slice(0, -1), c);
    const letter: Letter = last[0] === ">" ? (last[1] as Letter) : "M";
    const value = last[0] === ">" ? out.value : add(c.vars.M, out.value, last === "M+" ? 1 : -1);
    return { value: out.value, set: { ...out.set, [letter]: value }, markup: false };
  }
  if (t[0] === "Pol(" || t[0] === "Rec(") return convert(t, c);

  const percent = t.indexOf("%"), after = percent < 0 ? undefined : t[percent + 1];
  if (percent >= 0) {
    if (t.length > percent + 2 || (after !== undefined && after !== "+" && after !== "-")) throw new CalcError("Syntax", percent + 1);
    t = t.slice(0, percent);
  }
  const p = new Parser(t, c), value = p.sum();
  if (p.next !== undefined) p.syntax();
  if (percent < 0) return { value, set: {}, markup: false };

  return p.at(percent, () => {
    const hundred = num(100), top = p.top;
    if (after !== undefined) {
      if (top?.op !== "*") throw new CalcError("Syntax", percent + 1);
      return { value: add(top.a, num(value.v / 100), after === "+" ? 1 : -1), set: {}, markup: false };
    }
    if (!top) return { value: num(value.v / 100), set: {}, markup: false };
    if (top.op === "*") return { value: num(value.v / 100), set: {}, markup: true };
    const ratio = top.op === "/" ? value : num(div(value, top.b).v);
    return { value: num(mul(ratio, hundred).v), set: {}, markup: false };
  });
}
