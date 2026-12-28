/** Draws an input as it would be written by hand: stacked fractions, roots with a bar, raised powers. Input stays a plain list of keys, so this also works while it is half typed. */
import { CONSTANTS, isDigit, isName, POSTFIX, PREFIX, symbolAt, textOf } from "./engine.ts";
import type { Shown } from "./format.ts";

/** What a character is, for its colour. */
export type Kind = "number" | "operator" | "function" | "name" | "constant" | "nuclear" | "bracket" | "blank";
/** A character in the middle of its cell, or a line. `s` is the scale. */
type Item = { x: number; y: number; s: number; kind: Kind } & ({ ch: string } | { line: string });
export interface Mark { x: number; y: number; s: number }
/** Characters are 6 wide and 10 high at full size. Height is measured up and down from the middle of the line. */
export interface Box { w: number; up: number; down: number; items: Item[]; /** Where the cursor goes for each token, and after the last one. */ marks: Map<number, Mark> }

const CELL = 6, HALF = 5, SMALL = 0.7;
const box = (w = 0, up = HALF, down = HALF, items: Item[] = []): Box => ({ w, up, down, items, marks: new Map() });
const drawn = (w: number, up: number, down: number, line: string, kind: Kind) => box(w, up, down, [{ x: 0, y: 0, s: 1, kind, line }]);

/** Puts boxes together at the given offsets. */
function join(w: number, ...parts: [Box, number, number][]): Box {
  const out = box(w, 0, 0);
  for (const [b, dx, dy] of parts) {
    out.up = Math.max(out.up, b.up - dy);
    out.down = Math.max(out.down, b.down + dy);
    for (const item of b.items) out.items.push({ ...item, x: item.x + dx, y: item.y + dy });
    for (const [i, m] of b.marks) out.marks.set(i, { ...m, x: m.x + dx, y: m.y + dy });
  }
  return out;
}
const beside = (a: Box, b: Box) => join(a.w + b.w, [a, 0, 0], [b, a.w, 0]);
function scaled(b: Box, k: number): Box {
  const resize = <T extends Mark>(m: T): T => ({ ...m, x: m.x * k, y: m.y * k, s: m.s * k });
  return { w: b.w * k, up: b.up * k, down: b.down * k, items: b.items.map(resize), marks: new Map([...b.marks].map(([i, m]) => [i, resize(m)])) };
}

function text(s: string, kind: Kind): Box {
  const out = box();
  for (const ch of s) {
    if (ch !== " ") out.items.push({ ch, x: out.w + CELL / 2, y: 0, s: 1, kind });
    out.w += ch === " " ? CELL / 2 : CELL;
  }
  return out;
}
function bracket(up: number, down: number, open: boolean): Box {
  if (up <= HALF + 2.5 && down <= HALF + 0.5) return text(open ? "(" : ")", "bracket");
  const [edge, bend] = open ? [3.8, 0.4] : [1.2, 4.6];
  return drawn(5, up, down, `M${edge} ${-up + 0.5}C${bend} ${-up / 2} ${bend} ${down / 2} ${edge} ${down - 0.5}`, "bracket");
}
function stack(top: Box, bottom: Box): Box {
  const w = Math.max(top.w, bottom.w) + 3, gap = 0.6;
  return join(w + 1.5, [top, (w + 1.5 - top.w) / 2, -gap - top.down], [bottom, (w + 1.5 - bottom.w) / 2, gap + bottom.up], [drawn(w, 0, 0, `M.75 0H${w + 0.75}`, "operator"), 0, 0]);
}
function raise(base: Box, power: Box): Box {
  const p = scaled(power, SMALL);
  return join(base.w + p.w + 0.5, [base, 0, 0], [p, base.w, 4 - base.up - p.down]);
}
function root(body: Box, index?: Box): Box {
  const top = -body.up - 0.8, d = body.down, small = index && scaled(index, 0.6), left = Math.max(0, (small?.w ?? 0) - 2);
  const sign = drawn(6, -top + 0.4, d, `M.6 ${d - 4}L1.8 ${d - 4.7}L3.6 ${d - 0.9}L5.6 ${top}H${body.w + 6.6}`, "function");
  return join(left + body.w + 7.5, ...(small ? [[small, 0, d - 5.4 - small.down] as [Box, number, number]] : []), [sign, left, 0], [body, left + 6.2, 0]);
}

const kindOf = (t: string): Kind => (isDigit(t) || t === "E" || t === "dms" ? "number" : CONSTANTS[t] ? (CONSTANTS[t].nuclear ? "nuclear" : "constant") : isName(t) ? "name" : t === "(" || t === ")" ? "bracket" : PREFIX.has(t) && t !== "neg" ? "function" : "operator");
const RAISED: Record<string, string> = { sq: "2", cu: "3", inv: "−1", ud: "d", ur: "r" };

class Layout {
  i = 0;
  t: readonly string[];
  constructor(t: readonly string[]) { this.t = t; }
  get next() { return this.t[this.i]; }

  /** Moves past a token, noting where the cursor goes for it. */
  take(b: Box, x = 0): Box {
    b.marks.set(this.i++, { x, y: 0, s: 1 });
    return b;
  }
  /** Notes where the cursor goes after the last token. Called on the innermost part, because the next digit would join it. */
  end(b: Box): Box {
    if (this.i === this.t.length) b.marks.set(this.i, { x: b.w, y: 0, s: 1 });
    return b;
  }
  token(as?: string): Box {
    const t = this.next!, inverse = /^a((?:sin|cos|tan)h?)$/.exec(t);
    if (inverse) return this.end(this.take(beside(raise(text(inverse[1]!, "function"), text("−1", "function")), text(" ", "function"))));
    const constant = CONSTANTS[t];
    if (constant) {
      const kind = kindOf(t), base = text(symbolAt(this.t, this.i), kind), sub = scaled(text(constant.sub, kind), 0.6);
      return this.end(this.take(constant.sub ? join(base.w + sub.w + 0.5, [base, 0, 0], [sub, base.w - 0.3, 3]) : base));
    }
    return this.end(this.take(text(as ?? textOf(t), kindOf(t))));
  }
  /** Stands for a value still to be typed. */
  blank(): Box {
    const b = drawn(CELL, HALF, HALF, "M.8 -3.4H5.2V3.4H.8Z", "blank");
    if (this.i === this.t.length) b.marks.set(this.i, { x: 0, y: 0, s: 1 });
    return b;
  }

  starts(): boolean { return isDigit(this.next) || isName(this.next) || this.next === "("; }

  row(nested: boolean): Box {
    let out = box();
    if (this.i === this.t.length) this.end(out);
    while (this.next !== undefined && !(nested && this.next === ")")) {
      const next = this.next;
      const part = PREFIX.has(next) ? this.prefix() : this.starts() || next === "frac" || next === "^" || next === "xrt" ? this.fraction() : this.token();
      out = beside(out, part);
    }
    return out;
  }
  group(): Box {
    const start = this.i++, inner = this.row(true), { up, down } = inner;
    let out = beside(bracket(up, down, true), inner);
    out.marks.set(start, { x: 0, y: 0, s: 1 });
    if (this.next === ")") out = beside(out, this.end(this.take(bracket(up, down, false))));
    return out;
  }
  prefix(): Box {
    const name = this.next!;
    if (name === "sqrt" || name === "cbrt") {
      const start = this.i++, out = root(this.operand(), name === "cbrt" ? text("3", "function") : undefined);
      out.marks.set(start, { x: 0, y: 0, s: 1 });
      return out;
    }
    if (name === "exp" || name === "pow10") return raise(this.take(text(name === "exp" ? "e" : "10", "function")), this.operand());
    const out = this.token();
    return this.starts() || PREFIX.has(this.next ?? "") ? beside(out, this.operand()) : out;
  }
  /** What a function applies to. */
  operand(): Box {
    if (PREFIX.has(this.next ?? "")) return this.prefix();
    if (!this.starts() && this.next !== "frac") return this.blank();
    let out = this.fraction();
    while (isName(this.next)) out = beside(out, this.fraction());
    return out;
  }
  tight(level: () => Box): Box { return PREFIX.has(this.next ?? "") ? this.prefix() : this.starts() ? level() : this.blank(); }
  fraction(): Box {
    const parts = [this.power()];
    while (this.next === "frac") {
      const before = parts.at(-1)!;
      // In an empty part, the cursor goes at the start of its box.
      this.take(before, before.items.length === 1 && before.items[0]!.kind === "blank" ? 0 : before.w);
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
    let out = this.next === "(" ? this.group() : isDigit(this.next) ? this.number() : this.token();
    while (POSTFIX.has(this.next ?? "")) {
      const small = RAISED[this.next!];
      if (small) {
        const at = this.i++, x = out.w;
        out = raise(out, text(small, "operator"));
        out.marks.set(at, { x, y: 0, s: 1 });
        // The cursor goes after the raised part, but back on the line.
        this.end(out);
      } else out = beside(out, this.token());
    }
    return out;
  }
  number(): Box {
    let out = this.token(), angles = 0;
    while (isDigit(this.next) || this.next === "dms" || this.next === "E") {
      if (this.next !== "E") { out = beside(out, this.token(this.next === "dms" ? "°′″"[angles++ % 3] : undefined)); continue; }
      const base = this.take(text("×10", "number"));
      let power = box();
      if (this.i === this.t.length) this.end(power);
      if (this.t[this.i] === "neg" || this.t[this.i] === "-") power = this.token("−");
      while (isDigit(this.next)) power = beside(power, this.token());
      out = beside(out, raise(base, power));
    }
    return out;
  }
}
export const layout = (tokens: readonly string[]) => new Layout(tokens).row(false);

export function layoutResult({ main, exp }: Shown): Box {
  return layout([...main.replace(/[′″]/g, "°"), ...(exp === undefined ? [] : ["E", ...exp])].map((c) => (c === "⌟" ? "frac" : c === "°" ? "dms" : c)));
}
