/** Draws an input as it would be written by hand: stacked fractions, roots with a bar, raised powers. Input stays a plain list of keys, so this also works while it is half typed. */
import { isDigit, isName, POSTFIX, PREFIX, textOf } from "./engine.ts";
import { glyph, smallGlyph } from "./glyphs.ts";
import type { Shown } from "./format.ts";

type Dot = readonly [x: number, y: number];
/** Row 0 is the middle of a line of text, which has 3 rows above and below. Widths include a 1-dot gap. */
export interface Box {
  w: number; up: number; down: number; dots: Dot[];
  /** Where the cursor goes for each token, and after the last one. */
  marks: Map<number, Dot>;
}

const box = (w = 0, up = 3, down = 3, dots: Dot[] = []): Box => ({ w, up, down, dots, marks: new Map() });
/** Puts boxes together at the given offsets. */
function join(w: number, ...parts: [Box, number, number][]): Box {
  const out = box(w, 0, 0);
  for (const [b, dx, dy] of parts) {
    out.up = Math.max(out.up, b.up - dy);
    out.down = Math.max(out.down, b.down + dy);
    for (const [x, y] of b.dots) out.dots.push([x + dx, y + dy]);
    for (const [i, [x, y]] of b.marks) out.marks.set(i, [x + dx, y + dy]);
  }
  return out;
}
const beside = (a: Box, b: Box, dy = 0) => join(a.w + b.w, [a, 0, 0], [b, a.w, dy]);
const line = (x: number, y: number, w: number, h = 1): Dot[] => Array.from({ length: w * h }, (_, i) => [x + (i % w), y + Math.floor(i / w)] as const);

export function text(s: string, space = 3): Box {
  let out = box();
  for (const ch of s) out = beside(out, ch === " " ? box(space) : box(6, 3, 3, glyph(ch).map(([x, y]) => [x, y - 3] as const)));
  return out;
}
const small = (s: string) => [...s].reduce((out, ch) => beside(out, box(4, 2, 2, smallGlyph(ch).map(([x, y]) => [x, y - 2] as const))), box(0, 2, 2));

function bracket(up: number, down: number, open: boolean): Box {
  if (up <= 3 && down <= 3) return text(open ? "(" : ")");
  const [inner, edge] = open ? [2, 1] : [1, 2];
  return box(5, up, down, [[inner, -up], [inner, down], ...line(edge, 1 - up, 1, up + down - 1)]);
}
function stack(top: Box, bottom: Box): Box {
  const w = Math.max(top.w, bottom.w) + 1, centre = (b: Box) => Math.floor((w + 1 - b.w) / 2);
  return join(w + 1, [top, centre(top), -2 - top.down], [bottom, centre(bottom), 2 + bottom.up], [box(w, 0, 0, line(0, 0, w)), 0, 0]);
}
const raise = (base: Box, power: Box) => beside(base, power, 2 - base.up - power.down);
function root(body: Box, index?: Box): Box {
  const top = -body.up - 2, d = body.down;
  const sign = box(5, -top, d, [[0, d - 2], [1, d - 1], [1, d], [2, d - 3], [2, d - 2], ...line(3, top, 1, d - 3 - top), ...line(3, top, body.w + 2)]);
  const left = index ? index.w - 1 : 0;
  return join(left + body.w + 6, ...(index ? [[index, 0, -index.down] as [Box, number, number]] : []), [sign, left, 0], [body, left + 5, 0]);
}

class Layout {
  i = 0;
  t: readonly string[];
  constructor(t: readonly string[]) { this.t = t; }
  get next() { return this.t[this.i]; }

  /** Moves past a token, noting where the cursor goes for it. */
  take(b: Box, x = 0): Box {
    b.marks.set(this.i++, [x, 0]);
    return b;
  }
  /** Notes where the cursor goes after the last token. Called on the innermost part, because the next digit would join it. */
  end(b: Box): Box {
    if (this.i === this.t.length) b.marks.set(this.i, [b.w, 0]);
    return b;
  }
  token(): Box { return this.end(this.take(text(textOf(this.next!)))); }
  /** Stands for a value still to be typed. */
  blank(): Box {
    const b = box(6, 3, 3, [...line(0, -3, 5), ...line(0, 3, 5), ...line(0, -2, 1, 5), ...line(4, -2, 1, 5)]);
    if (this.i === this.t.length) b.marks.set(this.i, [0, 0]);
    return b;
  }

  starts(): boolean { return isDigit(this.next) || isName(this.next) || this.opens(); }
  opens(): boolean { return this.next === "(" || this.next === "Pol(" || this.next === "Rec(" || this.next === "logb"; }

  row(nested: boolean): Box {
    let out = box();
    if (this.i === this.t.length) this.end(out);
    while (this.next !== undefined && !(nested && (this.next === ")" || this.next === ","))) {
      const next = this.next;
      const part = PREFIX.has(next) ? this.prefix() : this.starts() || next === "frac" || next === "^" || next === "xrt" ? this.fraction() : this.token();
      out = beside(out, part);
    }
    return out;
  }
  group(): Box {
    const name = this.next!, start = this.i++;
    let inner = this.row(true);
    while (this.next === ",") inner = beside(beside(inner, this.token()), this.row(true));
    const { up, down } = inner;
    let out = beside(beside(text(name === "logb" ? "log" : name.slice(0, -1)), bracket(up, down, true)), inner);
    out.marks.set(start, [0, 0]);
    if (this.next === ")") out = beside(out, this.end(this.take(bracket(up, down, false))));
    return out;
  }
  prefix(): Box {
    const name = this.next!;
    if (name === "sqrt" || name === "cbrt") {
      const start = this.i++, out = root(this.operand(), name === "cbrt" ? small("3") : undefined);
      out.marks.set(start, [0, 0]);
      return out;
    }
    if (name === "exp" || name === "pow10") return raise(this.take(text(name === "exp" ? "e" : "10")), this.operand());
    const out = this.token();
    return this.starts() || PREFIX.has(this.next ?? "") ? beside(out, this.operand()) : out;
  }
  /** What a function applies to. */
  operand(): Box {
    if (PREFIX.has(this.next ?? "")) return this.prefix();
    if (!this.starts()) return this.blank();
    let out = this.fraction();
    while (isName(this.next)) out = beside(out, this.fraction());
    return out;
  }
  tight(level: () => Box): Box { return PREFIX.has(this.next ?? "") ? this.prefix() : this.starts() ? level() : this.blank(); }
  fraction(): Box {
    const parts = [this.power()];
    while (this.next === "frac") {
      const before = parts.at(-1)!;
      this.take(before, before.w);
      parts.push(this.tight(() => this.power()));
    }
    if (parts.length === 1) return parts[0]!;
    const [top, bottom] = parts.splice(-2) as [Box, Box];
    return [...parts, stack(top, bottom)].reduce((a, b) => beside(a, b));
  }
  power(): Box {
    let out = this.starts() ? this.postfix() : this.blank();
    while (this.next === "^" || this.next === "xrt") {
      const isRoot = this.next === "xrt";
      this.take(out, out.w);
      const right = this.tight(() => this.postfix());
      out = isRoot ? root(right, out) : raise(out, right);
    }
    return out;
  }
  postfix(): Box {
    let out = this.opens() ? this.group() : isDigit(this.next) ? this.number() : this.token();
    while (POSTFIX.has(this.next ?? "")) out = beside(out, this.token(), 3 - out.up);
    return out;
  }
  number(): Box {
    let out = this.token();
    while (isDigit(this.next) || this.next === "dms" || this.next === "E") {
      const wasE = this.next === "E";
      out = beside(out, this.token());
      if (wasE && (this.t[this.i] === "neg" || this.t[this.i] === "-")) out = beside(out, this.token());
    }
    return out;
  }
}
export const layout = (tokens: readonly string[]) => new Layout(tokens).row(false);

export function layoutResult({ main, exp }: Shown): Box {
  const out = layout([...main].map((c) => (c === "⌟" ? "frac" : c === "°" ? "dms" : c)));
  return exp ? join(out.w + 12 + exp.length * 4, [out, 0, 0], [small("×10"), out.w, 1], [small(exp), out.w + 12, -2]) : out;
}
