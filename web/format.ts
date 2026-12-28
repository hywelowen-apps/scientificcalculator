import type { Value } from "./engine.ts";
import { num } from "./engine.ts";

export type Notation = { kind: "Norm" | "Fix" | "Sci"; n: number };
/** `main` uses digits - . ⌟ and °. `exp` is the small power of ten. */
export interface Shown { main: string; exp?: string }

/** x × 10^e, without the error of multiplying by a power of ten. */
function scale(x: number, e: number): number {
  const [m, p = "0"] = String(x).split("e") as [string, string?];
  return Number(`${m}e${Number(p) + e}`);
}
/** Rounds half up in decimal, unlike toFixed: 1.005 to 2 places is 1.01. */
const round = (x: number, places: number) => Math.sign(x) * scale(Math.round(scale(Number(Math.abs(x).toPrecision(15)), places)), -places);
const trim = (s: string) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);
const exponent = (x: number) => (x === 0 ? 0 : Number(x.toExponential().split("e")[1]));

function scientific(v: number, digits: number, keepZeros: boolean): Shown {
  let e = exponent(v), m = round(scale(v, -e), digits - 1);
  if (Math.abs(m) >= 10) { m /= 10; e++; }
  const s = m.toFixed(digits - 1);
  return { main: keepZeros ? s : trim(s), exp: String(e) };
}

export function formatNumber(v: number, { kind, n }: Notation): Shown {
  if (kind === "Sci") return scientific(v, n || 10, true);
  const size = Math.abs(v);
  const whole = Math.max(1, exponent(v) + 1), places = Math.max(0, 10 - whole);
  if (round(size, Math.min(places, 9)) >= 1e10) return scientific(v, 10, false);
  if (kind === "Fix") return { main: round(v, Math.min(n, places)).toFixed(Math.min(n, places)).replace(/^-(?=[0.]*$)/, "") };
  if (size !== 0 && size < (n === 1 ? 1e-2 : 1e-9)) return scientific(v, 10, false);
  return { main: trim(round(v, places).toFixed(places)) };
}

/** `offset` moves the power of ten in threes from the usual one. */
export function formatEng(v: number, offset: number): Shown {
  const e = Math.floor(exponent(v) / 3) * 3 + offset * 3, m = scale(v, -e);
  const whole = Math.max(1, exponent(m) + 1);
  if (whole > 10 || Math.abs(e) > 99) return scientific(v, 10, false);
  const places = 10 - whole;
  return { main: trim(round(m, places).toFixed(places)), exp: String(e) };
}

/** The value rounded as displayed, for the Rnd key. */
export function roundAsShown(value: Value, notation: Notation): Value {
  const { main, exp } = formatNumber(value.v, notation);
  return num(Number(`${main}e${exp ?? 0}`));
}

/** Undefined if it needs more than 10 digits and separators. */
export function formatFraction(value: Value, improper: boolean): Shown | undefined {
  if (!value.f || value.f[1] === 1) return undefined;
  const [n, d] = value.f, size = Math.abs(n), whole = Math.floor(size / d);
  const parts = improper || whole === 0 ? [size, d] : [whole, size % d, d];
  const main = parts.join("⌟");
  return main.length > 10 ? undefined : { main: (n < 0 ? "-" : "") + main };
}

/** Finds the simple fraction behind a decimal such as 2.75. */
export function toFraction(v: number): Value | undefined {
  const size = Math.abs(v);
  if (size >= 1e8 || Number.isInteger(v)) return undefined;
  let x = size, [n0, d0, n1, d1] = [0, 1, 1, 0];
  for (let i = 0; i < 30; i++) {
    const a = Math.floor(x);
    [n0, d0, n1, d1] = [n1, d1, a * n1 + n0, a * d1 + d0];
    if (d1 > 1e8 || n1 > 1e9) return undefined;
    if (Math.abs(n1 / d1 - size) <= 1e-13 * Math.max(1, size)) {
      return d1 === 1 ? undefined : { v, f: [Math.sign(v) * n1, d1] };
    }
    x = 1 / (x - a);
  }
  return undefined;
}

export function formatDms(v: number): Shown | undefined {
  const size = Math.abs(v);
  if (size >= 1e6) return undefined;
  // Seconds get what is left of the 10 digits, up to 2 places.
  const places = size < 1e4 ? 2 : size < 1e5 ? 1 : 0;
  const total = round(size * 3600, places);
  const d = Math.floor(total / 3600), m = Math.floor((total - d * 3600) / 60), s = round(total - d * 3600 - m * 60, places);
  return { main: `${v < 0 && total ? "-" : ""}${d}°${m}°${s}` };
}
