/** Parses and works out an expression, following the order of operations in the README. */

import { toFraction } from "./format.ts";

export type Unit = "Deg" | "Rad";
/** `f` is the exact fraction, when there is one. Whole numbers have a denominator of 1. */
export interface Value { v: number; f?: [number, number]; dms?: boolean }
export interface Context { unit: Unit; ans: Value }
export type ErrorKind = "Math" | "Syntax" | "Stack";

export class CalcError extends Error {
  kind: ErrorKind;
  /** Which token the cursor should go to. */
  at: number;
  constructor(kind: ErrorKind, at: number) { super(`${kind} ERROR`); this.kind = kind; this.at = at; }
}

const C = 299792458, H = 6.62607015e-34, HBAR = H / (2 * Math.PI), KB = 1.380649e-23, NA = 6.02214076e23;
/** One MeV in joules. */
const MEV = 1.602176634e-13;
/** CODATA 2022 values, from https://physics.nist.gov/constants. The tokens start with # to keep them apart from other letters.
 * The first set is in SI units. The second is in MeV and fm, with masses as rest energies, and has its own tokens so that old calculations keep their meaning. */
export const CONSTANTS: Record<string, { symbol: string; sub: string; value: number; name: string; unit: string; nuclear?: true }> = {
  "#c": { symbol: "c", sub: "", value: C, name: "speed of light", unit: "m/s" },
  "#h": { symbol: "h", sub: "", value: H, name: "Planck constant", unit: "J s" },
  "#hbar": { symbol: "ħ", sub: "", value: HBAR, name: "reduced Planck constant", unit: "J s" },
  "#qe": { symbol: "q", sub: "e", value: 1.602176634e-19, name: "elementary charge", unit: "C" },
  "#kB": { symbol: "k", sub: "B", value: KB, name: "Boltzmann constant", unit: "J/K" },
  "#NA": { symbol: "N", sub: "A", value: NA, name: "Avogadro constant", unit: "per mol" },
  "#G": { symbol: "G", sub: "", value: 6.67430e-11, name: "gravitational constant", unit: "m³/(kg s²)" },
  "#eps0": { symbol: "ε", sub: "0", value: 8.8541878188e-12, name: "permittivity of free space", unit: "F/m" },
  "#mu0": { symbol: "μ", sub: "0", value: 1.25663706127e-6, name: "permeability of free space", unit: "N/A²" },
  "#me": { symbol: "m", sub: "e", value: 9.1093837139e-31, name: "electron mass", unit: "kg" },
  "#mp": { symbol: "m", sub: "p", value: 1.67262192595e-27, name: "proton mass", unit: "kg" },
  "#mn": { symbol: "m", sub: "n", value: 1.67492750056e-27, name: "neutron mass", unit: "kg" },
  "#u": { symbol: "u", sub: "", value: 1.66053906892e-27, name: "atomic mass unit", unit: "kg" },

  "#MeV.hbarc": { symbol: "ħc", sub: "", value: HBAR * C / MEV * 1e15, name: "ħ × speed of light", unit: "MeV fm", nuclear: true },
  "#MeV.h": { symbol: "h", sub: "", value: H / MEV, name: "Planck constant", unit: "MeV s", nuclear: true },
  "#MeV.hbar": { symbol: "ħ", sub: "", value: HBAR / MEV, name: "reduced Planck constant", unit: "MeV s", nuclear: true },
  "#MeV.alpha": { symbol: "α", sub: "", value: 7.2973525643e-3, name: "fine-structure constant", unit: "no unit", nuclear: true },
  "#MeV.kB": { symbol: "k", sub: "B", value: KB / MEV, name: "Boltzmann constant", unit: "MeV/K", nuclear: true },
  "#MeV.NA": { symbol: "N", sub: "A", value: NA, name: "Avogadro constant", unit: "per mol", nuclear: true },
  "#MeV.md": { symbol: "m", sub: "d", value: 1875.61294500, name: "deuteron mass", unit: "MeV/c²", nuclear: true },
  "#MeV.ma": { symbol: "m", sub: "α", value: 3727.3794118, name: "alpha particle mass", unit: "MeV/c²", nuclear: true },
  "#MeV.muN": { symbol: "μ", sub: "N", value: 3.15245125417e-14, name: "nuclear magneton", unit: "MeV/T", nuclear: true },
  "#MeV.me": { symbol: "m", sub: "e", value: 0.51099895069, name: "electron mass", unit: "MeV/c²", nuclear: true },
  "#MeV.mp": { symbol: "m", sub: "p", value: 938.27208943, name: "proton mass", unit: "MeV/c²", nuclear: true },
  "#MeV.mn": { symbol: "m", sub: "n", value: 939.56542194, name: "neutron mass", unit: "MeV/c²", nuclear: true },
  "#MeV.u": { symbol: "u", sub: "", value: 931.49410372, name: "atomic mass unit", unit: "MeV/c²", nuclear: true },
};

/** One token is one key press, and is read out as this text. */
export const TEXT: Record<string, string> = {
  "*": "×", "/": "÷", "-": "−", neg: "-", E: "×10^", frac: "/", sq: "²", cu: "³", inv: "⁻¹", xrt: "ˣ√", sqrt: "√", cbrt: "³√",
  log: "log ", ln: "ln ", abs: "abs ", pow10: "10^", exp: "e^", sin: "sin ", cos: "cos ", tan: "tan ",
  asin: "sin⁻¹ ", acos: "cos⁻¹ ", atan: "tan⁻¹ ", sinh: "sinh ", cosh: "cosh ", tanh: "tanh ",
  asinh: "sinh⁻¹ ", acosh: "cosh⁻¹ ", atanh: "tanh⁻¹ ", pi: "π", ce: "e",
  dms: "°", ud: "ᵈ", ur: "ʳ",
};
export const textOf = (t: string) => { const c = CONSTANTS[t]; return c ? c.symbol + c.sub : TEXT[t] ?? t; };
/** ħc is one constant, so a power applies to all of it and it needs brackets: (ħc)². */
export const symbolAt = (tokens: readonly string[], i: number) => {
  const s = CONSTANTS[tokens[i]!]?.symbol ?? "", next = tokens[i + 1] ?? "";
  return s.length > 1 && (POSTFIX.has(next) || next === "^") ? `(${s})` : s;
};
/** False for keys that no longer exist, which an old history can contain. */
export const isToken = (t: unknown) => typeof t === "string" && (Object.hasOwn(TEXT, t) || isName(t) || /^[0-9.+^!()%]$/.test(t));

export const PREFIX: ReadonlySet<string> = new Set(["neg", "abs", "sqrt", "cbrt", "log", "ln", "pow10", "exp", "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh"]);
export const POSTFIX: ReadonlySet<string> = new Set(["sq", "cu", "inv", "!", "ud", "ur"]);
export const isDigit = (t: string | undefined) => t !== undefined && /^[0-9.]$/.test(t);
export const isName = (t: string | undefined) => t === "pi" || t === "ce" || t === "Ans" || (t !== undefined && Object.hasOwn(CONSTANTS, t));

const gcd = (a: number, b: number): number => { while (b) [a, b] = [b, a % b]; return a; };
/** Rounds away binary noise, so that 0.1 + 0.2 is 0.3. Values with no short decimal, such as √2, keep every digit. */
function tidy(x: number): number {
  if (x === 0) return 0;
  const [m, e] = x.toExponential(14).split("e") as [string, string];
  return /\.\d{0,11}0{3,}$/.test(m) ? Number(`${m}e${e}`) : x;
}

/** Wide enough for formulas such as k⁴/h³, whose steps go below 1e-99. */
const LARGEST = 1e300, SMALLEST = 1e-300;
export function num(v: number): Value {
  if (Number.isNaN(v) || Math.abs(v) >= LARGEST) throw new CalcError("Math", -1);
  v = Math.abs(v) < SMALLEST ? 0 : tidy(v);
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

/** x less a number near it. 1.0000001 is not exact in binary, which shows once the 1 is taken away, so this gives back the decimal that was meant. */
function beyond(x: number, near: number): number {
  const rest = x - near, places = 14 - Math.floor(Math.log10(Math.abs(x)));
  if (Math.abs(rest) > Math.abs(x) / 2 || places < 0 || places > 100) return rest;
  const short = Number(rest.toFixed(places));
  return Math.abs(rest - short) <= 2.3e-16 * Math.abs(x) ? short : rest;
}

const DEGREES: Record<Unit, number> = { Deg: 1, Rad: 180 / Math.PI };
const TRIG_LIMIT: Record<Unit, number> = { Deg: 4.5e10, Rad: 785398163.4 };
/** Works from the nearest multiple of 90°, so that it is exact there and keeps every digit close by. */
function trig(name: "sin" | "cos" | "tan", x: number, unit: Unit): number {
  if (Math.abs(x) >= TRIG_LIMIT[unit]) throw new CalcError("Math", -1);
  const quarters = x / (unit === "Deg" ? 90 : Math.PI / 2), whole = Math.round(quarters);
  let rest = 0;
  if (unit === "Deg") rest = (beyond(x, whole * 90) * Math.PI) / 180;
  // Radians are left alone unless they are a multiple of π/2, to the last digit or so.
  else if (whole === 0 || Math.abs(quarters - whole) >= 1e-14 * Math.abs(whole)) return Math[name](x);
  const odd = whole % 2 !== 0;
  if (name === "tan") return odd ? (rest === 0 ? NaN : -1 / Math.tan(rest)) : Math.tan(rest);
  const turn = (((name === "sin" ? whole : whole + 1) % 4) + 4) % 4;
  return (turn > 1 ? -1 : 1) * (turn % 2 ? Math.cos(rest) : Math.sin(rest)) || 0;
}
const angle = (radians: number, unit: Unit) => (unit === "Rad" ? radians : (radians * 180) / Math.PI / DEGREES[unit]);

/** `f` is the power as an exact fraction, if it is one. A negative number has a real power p/q when q is odd: (-8)^(2/3) is 4. */
function power(x: number, y: number, f?: [number, number]): number {
  if (x === 0 && y <= 0) throw new CalcError("Math", -1);
  if (x < 0 && !Number.isInteger(y)) {
    const root = Math.round(1 / y);
    if (!f && Math.abs(1 / y - root) <= 1e-12 * Math.abs(root)) f = [1, root];
    // Only simple fractions, because every number is close to a complicated one.
    if (!f) { const near = toFraction(y)?.f; if (near && near[1] <= 1e4) f = near; }
    if (!f || f[1] % 2 === 0) throw new CalcError("Math", -1);
    return (f[0] % 2 === 0 ? 1 : -1) * power(-x, y);
  }
  // A small error in 1.0001 would be multiplied by a large power.
  return Math.abs(x - 1) < 0.01 ? Math.exp(y * Math.log1p(beyond(x, 1))) : Math.pow(x, y);
}

/** A fraction to a whole power stays a fraction, if it is short enough. */
function raise(a: Value, b: Value): Value {
  if (a.f && isFraction(a) && a.v !== 0 && Number.isInteger(b.v)) {
    const [n, d] = a.f.map((part) => Math.pow(part, Math.abs(b.v))) as [number, number];
    if (Math.abs(n) < 1e10 && d < 1e10) return b.v < 0 ? fraction(d, n) : fraction(n, d);
  }
  return num(power(a.v, b.v, b.f));
}
const ln = (x: number) => (x > 0.5 && x < 2 ? Math.log1p(beyond(x, 1)) : x > 0 ? Math.log(x) : NaN);
function acos(x: number): number {
  const near = 2 * Math.asin(Math.sqrt(-beyond(Math.abs(x), 1) / 2));
  return Math.abs(x) < 0.5 ? Math.acos(x) : x > 0 ? near : Math.PI - near;
}
function acosh(x: number): number {
  const more = beyond(x, 1);
  return x < 1 ? NaN : x < 2 ? Math.log1p(more + Math.sqrt(more * (2 + more))) : Math.acosh(x);
}
function atanh(x: number): number {
  const less = -beyond(Math.abs(x), 1);
  return Math.abs(x) < 0.5 ? Math.atanh(x) : (Math.sign(x) * Math.log((2 - less) / less)) / 2;
}

function applyPrefix(name: string, a: Value, unit: Unit): Value {
  const x = a.v;
  switch (name) {
    case "neg": return { ...a, v: -x || 0, ...(a.f && { f: [-a.f[0] || 0, a.f[1]] as [number, number] }) };
    case "abs": return x < 0 ? applyPrefix("neg", a, unit) : a;
    case "sqrt": return num(Math.sqrt(x));
    case "cbrt": return num(Math.cbrt(x));
    case "log": return num(x > 0.5 && x < 2 ? ln(x) / Math.LN10 : x > 0 ? Math.log10(x) : NaN);
    case "ln": return num(ln(x));
    case "pow10": return num(Math.pow(10, x));
    case "exp": return num(Math.exp(x));
    case "sin": case "cos": case "tan": return num(trig(name, x, unit));
    case "asin": return num(angle(Math.asin(x), unit));
    case "acos": return num(angle(acos(x), unit));
    case "atan": return num(angle(Math.atan(x), unit));
    case "sinh": return num(Math.sinh(x));
    case "cosh": return num(Math.cosh(x));
    case "tanh": return num(Math.tanh(x));
    case "asinh": return num(Math.asinh(x));
    case "acosh": return num(acosh(x));
    default: return num(atanh(x));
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
      const from: Unit = name === "ud" ? "Deg" : "Rad";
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
  product(): Value { return this.binary(() => this.beforeFunction(), { "*": mul, "/": div }); }
  /** 2√3 and 2(3+4) */
  beforeFunction(): Value {
    let a = this.prefix();
    while (this.next !== undefined && this.next !== "neg" && (PREFIX.has(this.next) || this.next === "(" || isName(this.next))) {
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
        if (!root) return raise(left, b);
        if (left.v === 0) throw new CalcError("Math", -1);
        return num(power(b.v, 1 / left.v, left.f && [left.f[1], left.f[0]]));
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
    if (!isName(t)) this.syntax();
    this.i++;
    if (t === "pi") return { v: Math.PI };
    if (t === "ce") return { v: Math.E };
    if (t === "Ans") return this.c.ans;
    return num(CONSTANTS[t]!.value);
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
      if (this.i === digits || this.i - digits > 3) this.syntax();
    }
    return this.at(start, () => num(s === "." ? 0 : Number(s)));
  }
}

export interface Outcome {
  value: Value;
  /** True after A×B%, when + or - can follow to add or take off that percentage. */
  markup: boolean;
}

/** Works out a whole input, which may end with %. */
export function run(tokens: readonly string[], c: Context): Outcome {
  let t = tokens;
  const percent = t.indexOf("%"), after = percent < 0 ? undefined : t[percent + 1];
  if (percent >= 0) {
    if (t.length > percent + 2 || (after !== undefined && after !== "+" && after !== "-")) throw new CalcError("Syntax", percent + 1);
    t = t.slice(0, percent);
  }
  const p = new Parser(t, c), value = p.sum();
  if (p.next !== undefined) p.syntax();
  if (percent < 0) return { value, markup: false };

  return p.at(percent, () => {
    const hundred = num(100), top = p.top;
    if (after !== undefined) {
      if (top?.op !== "*") throw new CalcError("Syntax", percent + 1);
      return { value: add(top.a, num(value.v / 100), after === "+" ? 1 : -1), markup: false };
    }
    if (!top) return { value: num(value.v / 100), markup: false };
    if (top.op === "*") return { value: num(value.v / 100), markup: true };
    const ratio = top.op === "/" ? value : num(div(value, top.b).v);
    return { value: num(mul(ratio, hundred).v), markup: false };
  });
}
