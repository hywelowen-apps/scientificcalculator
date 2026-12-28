/** What the keys do. It knows nothing about the page, so the tests can press keys directly. */
import { CalcError, LETTERS, run, textOf, type ErrorKind, type Letter, type Unit, type Value } from "./engine.ts";
import { formatDms, formatEng, formatFraction, formatNumber, roundAsShown, toFraction, type Notation, type Shown } from "./format.ts";

export interface Key {
  id: string; label: string; does: string;
  shift?: string; shiftDoes?: string;
  alpha?: string; alphaDoes?: string;
  name?: string;
}
const k = (id: string, label: string, does: string, shift?: string, shiftDoes?: string, alpha?: string, alphaDoes?: string): Key =>
  ({ id, label, does, ...(shift && { shift, shiftDoes }), ...(alpha && { alpha, alphaDoes: alphaDoes ?? `v${alpha}` }) });

export const TOP_KEYS: Key[] = [
  k("shift", "SHIFT", "shift"), k("alpha", "ALPHA", "alpha"), k("mode", "MODE", "mode"), k("on", "ON", "ac"),
  k("abs", "Abs", "abs"), k("cu", "x³", "cu"), k("inv", "x⁻¹", "inv", "x!", "!"), k("logb", "logₐb", "logb"),
];
export const PAD_KEYS: Key[] = [k("up", "▲", "up"), k("left", "◀", "left"), k("right", "▶", "right"), k("down", "▼", "down")];
export const FUNCTION_KEYS: Key[] = [
  k("frac", "a/b", "frac"), k("sqrt", "√", "sqrt", "³√", "cbrt"), k("sq", "x²", "sq"), k("pow", "xʸ", "^", "ˣ√", "xrt"), k("log", "log", "log", "10ˣ", "pow10"), k("ln", "ln", "ln", "eˣ", "exp"),
  k("neg", "(−)", "neg", undefined, undefined, "A"), k("dms", "° ′ ″", "dms", undefined, undefined, "B"), k("hyp", "hyp", "hyp", undefined, undefined, "C"),
  k("sin", "sin", "sin", "sin⁻¹", "asin", "D"), k("cos", "cos", "cos", "cos⁻¹", "acos", "E"), k("tan", "tan", "tan", "tan⁻¹", "atan", "F"),
  k("rcl", "RCL", "rcl", "STO", "sto"), k("eng", "ENG", "eng", "←", "engBack"), k("open", "(", "(", "%", "%"), k("close", ")", ")", ",", ",", "X"),
  k("sd", "S⇔D", "sd", "a b/c", "improper", "Y"), k("mplus", "M+", "M+", "M−", "M-", "M"),
];
export const NUMBER_KEYS: Key[] = [
  k("7", "7", "7"), k("8", "8", "8"), k("9", "9", "9", "CLR", "clr"), k("del", "DEL", "del", "INS", "ins"), k("ac", "AC", "ac"),
  k("4", "4", "4"), k("5", "5", "5"), k("6", "6", "6"), k("mul", "×", "*", "nPr", "npr"), k("div", "÷", "/", "nCr", "ncr"),
  k("1", "1", "1"), k("2", "2", "2"), k("3", "3", "3"), k("add", "+", "+", "Pol", "Pol("), k("sub", "−", "-", "Rec", "Rec("),
  k("0", "0", "0", "Rnd", "rnd"), k("dot", ".", ".", "Ran#", "Ran"), k("exp", "×10ˣ", "E", "π", "pi", "e", "ce"), k("ans", "Ans", "Ans", "DRG▸", "drg"), k("eq", "=", "="),
];
const KEYS = new Map([...TOP_KEYS, ...PAD_KEYS, ...FUNCTION_KEYS, ...NUMBER_KEYS].map((key) => [key.id, key]));

/** After a result, these carry on from it; anything else starts afresh. */
const CONTINUES = new Set(["+", "-", "*", "/", "^", "xrt", "sq", "cu", "inv", "!", "npr", "ncr", "ud", "ur", "ug"]);
const MAX_STEPS = 79;
const MAX_HISTORY = 30;

type Menu = "angle" | "notation" | "fix" | "sci" | "norm" | "drg" | "clr" | "clrVars" | "clrSetup" | "clrAll";
const MENUS: Record<Menu, [string, string]> = {
  angle: ["Deg Rad Gra", " 1   2   3"], notation: ["Fix Sci Norm", " 1   2   3"],
  fix: ["Fix 0~9?", ""], sci: ["Sci 0~9?", ""], norm: ["Norm 1~2?", ""], drg: ["D  R  G", "1  2  3"],
  clr: ["Mcl Mode All", " 1   2    3"], clrVars: ["Mem clear =", ""], clrSetup: ["Mode clear =", ""], clrAll: ["Reset all =", ""],
};

interface Entry { tokens: string[]; value: Value }
interface Saved { unit: Unit; notation: Notation; ans: Value; vars: Record<Letter, Value>; history: Entry[] }
type Look = { as: "auto" | "decimal" | "mixed" | "improper" | "dms" } | { as: "eng"; offset: number };

export interface View {
  /** What has been typed, as keys and as text. In a menu, the text is the menu's first line. */
  tokens: string[];
  line: string[];
  cursor?: { at: number; style: "over" | "insert" | "full" };
  menu?: string;
  result?: Shown;
  error?: ErrorKind;
  on: string[];
}

const zero = (): Value => ({ v: 0, f: [0, 1] });
const noVars = () => Object.fromEntries(LETTERS.map((l) => [l, zero()])) as Record<Letter, Value>;
const isValue = (x: unknown): x is Value => typeof x === "object" && x !== null && Number.isFinite((x as Value).v);

export class Calculator {
  unit: Unit = "Deg";
  notation: Notation = { kind: "Norm", n: 1 };
  ans: Value = zero();
  vars = noVars();
  history: Entry[] = [];

  private tokens: string[] = [];
  private cursor = 0;
  private insert = false;
  private state: "edit" | "result" | "error" = "edit";
  private value: Value = zero();
  private look: Look = { as: "auto" };
  private error: CalcError | undefined;
  private markup = false;
  private replay = 0;
  private held: "shift" | "alpha" | "sto" | "rcl" | undefined;
  private hyp = false;
  private menu: Menu | undefined;

  press(id: string): void {
    const key = KEYS.get(id);
    if (!key) return;
    const held = this.held;
    this.held = undefined;
    if (this.menu) return this.choose(key);

    if (held === "sto" || held === "rcl") {
      if (key.alphaDoes && /^v/.test(key.alphaDoes)) return held === "sto" ? this.store(key.alphaDoes[1]!) : this.recall(key.alphaDoes);
      if (key.id !== "ac" && key.id !== "on") return;
    }
    const does = held === "shift" ? key.shiftDoes ?? key.does : held === "alpha" ? key.alphaDoes ?? key.does : key.does;
    if (does === "shift" || does === "alpha") { this.held = held === does ? undefined : does; return; }
    if (does === "sto" || does === "rcl") { this.held = does; return; }
    if (does === "hyp") { this.hyp = !this.hyp; return; }
    const hyp = this.hyp && /^a?(sin|cos|tan)$/.test(does);
    this.hyp = false;
    this.act(hyp ? `${does}h` : does);
  }

  private act(does: string): void {
    // Only AC and the arrows work while an error is showing.
    if (this.state === "error" && !["ac", "left", "right"].includes(does)) return;
    switch (does) {
      case "ac": this.edit([], 0); this.replay = this.history.length; return;
      case "mode": this.menu = "angle"; return;
      case "clr": this.menu = "clr"; return;
      case "drg": this.menu = "drg"; return;
      case "left": case "right": return this.move(does === "left" ? -1 : 1);
      case "up": case "down": return this.back(does === "up" ? -1 : 1);
      case "ins": if (this.state === "edit") this.insert = !this.insert; return;
      case "del": return this.remove();
      case "=": if (this.state === "result") this.edit(this.tokens, 0); return this.execute();
      case "%": case "M+": case "M-": return this.finish(does);
      case "rnd":
        if (this.state !== "result") return;
        this.value = this.ans = roundAsShown(this.value, this.notation);
        this.look = { as: "decimal" };
        return;
      case "eng": case "engBack": {
        if (this.state !== "result") return;
        const step = does === "eng" ? -1 : 1, look = this.look;
        this.look = { as: "eng", offset: look.as === "eng" ? look.offset + step : step === 1 ? 1 : 0 };
        return;
      }
      case "improper": case "sd": case "frac": case "dms":
        if (this.state === "result") return this.switchLook(does === "sd" ? "frac" : does);
        if (does === "improper" || does === "sd") return;
    }
    this.type(does);
  }

  private type(token: string): void {
    if (this.state === "result") {
      if (this.markup && (token === "+" || token === "-")) {
        this.edit([...this.tokens, token], this.tokens.length + 1);
        return this.execute();
      }
      const carryOn = CONTINUES.has(token);
      if (carryOn) this.ans = this.value;
      this.edit(carryOn ? ["Ans"] : [], carryOn ? 1 : 0);
    }
    const over = !this.insert && this.cursor < this.tokens.length;
    if (!over && this.tokens.length >= MAX_STEPS) return;
    this.tokens.splice(this.cursor++, over ? 1 : 0, token);
  }

  private edit(tokens: string[], cursor: number): void {
    this.state = "edit";
    this.tokens = [...tokens];
    this.cursor = cursor;
    this.insert = false;
    this.markup = false;
    this.error = undefined;
  }
  private move(step: number): void {
    if (this.state === "error") return this.edit(this.tokens, Math.min(this.error!.at, this.tokens.length));
    if (this.state === "result") return this.edit(this.tokens, step < 0 ? this.tokens.length : 0);
    this.cursor = Math.min(this.tokens.length, Math.max(0, this.cursor + step));
  }
  private remove(): void {
    if (this.state !== "edit") return;
    if (this.cursor === this.tokens.length) this.cursor = Math.max(0, this.cursor - 1);
    this.tokens.splice(this.cursor, 1);
  }
  private back(step: number): void {
    const at = this.replay + step, entry = this.history[at];
    if (!entry) return;
    this.edit(entry.tokens, 0);
    this.replay = at;
    this.show(entry.value);
  }
  private show(value: Value): void {
    this.state = "result";
    this.value = value;
    this.look = { as: "auto" };
  }

  private execute(): void {
    if (!this.tokens.length) return;
    this.insert = false;
    try {
      const out = run(this.tokens, { unit: this.unit, ans: this.ans, vars: this.vars });
      Object.assign(this.vars, out.set);
      this.ans = out.value;
      this.history.push({ tokens: [...this.tokens], value: out.value });
      this.history.splice(0, this.history.length - MAX_HISTORY);
      this.replay = this.history.length - 1;
      this.show(out.value);
      this.markup = out.markup;
    } catch (e) {
      if (!(e instanceof CalcError)) throw e;
      this.state = "error";
      this.error = e;
    }
  }
  /** Works out the input and does something with it. After a result, it uses that result. */
  private finish(token: string): void {
    if (this.state === "error") return;
    if (this.state === "result") { this.ans = this.value; this.edit(["Ans"], 1); }
    if (!this.tokens.length) return;
    const last = this.tokens.at(-1)!;
    // Replaces an earlier ending, when a replayed calculation is edited.
    const tokens = last === "%" || last === "M+" || last === "M-" || last[0] === ">" ? this.tokens.slice(0, -1) : this.tokens;
    this.edit([...tokens, token], tokens.length + 1);
    this.execute();
  }
  private store(letter: string): void { this.finish(`>${letter}`); }
  private recall(token: string): void {
    if (this.state === "error") return;
    if (this.state === "edit" && this.tokens.length) return this.type(token);
    this.edit([token], 1);
    this.execute();
  }

  private switchLook(does: "improper" | "frac" | "dms"): void {
    const now = this.look.as === "auto" ? (this.value.dms ? "dms" : formatFraction(this.value, false) ? "mixed" : "decimal") : this.look.as;
    if (does === "dms") { this.look = { as: now === "dms" ? "decimal" : "dms" }; return; }
    if (!this.value.f) this.value = { ...this.value, ...toFraction(this.value.v) };
    const next = does === "frac" ? (now === "mixed" || now === "improper" ? "decimal" : "mixed") : now === "improper" ? "mixed" : "improper";
    this.look = { as: next };
  }

  private choose(key: Key): void {
    const menu = this.menu!, n = /^\d$/.test(key.id) ? Number(key.id) : -1;
    if (key.does === "ac") { this.menu = undefined; return; }
    if (key.id === "mode") { this.menu = menu === "angle" ? "notation" : menu === "notation" ? undefined : "angle"; return; }
    if (key.id === "eq" && menu.startsWith("clr") && menu !== "clr") return this.clear(menu);
    if (n < 0) return;
    const pick = <T>(options: T[]) => options[n - 1];
    if (menu === "fix" || menu === "sci") { this.notation = { kind: menu === "fix" ? "Fix" : "Sci", n }; this.menu = undefined; return; }
    if (n < 1 || n > 3) return;
    if (menu === "angle") { this.unit = pick<Unit>(["Deg", "Rad", "Gra"])!; this.menu = undefined; }
    else if (menu === "notation") this.menu = pick<Menu>(["fix", "sci", "norm"]);
    else if (menu === "norm" && n < 3) { this.notation = { kind: "Norm", n }; this.menu = undefined; }
    else if (menu === "drg") { this.menu = undefined; if (this.state !== "error") this.type(pick(["ud", "ur", "ug"])!); }
    else if (menu === "clr") this.menu = pick<Menu>(["clrVars", "clrSetup", "clrAll"]);
  }
  private clear(menu: Menu): void {
    if (menu !== "clrSetup") this.vars = noVars();
    if (menu !== "clrVars") { this.unit = "Deg"; this.notation = { kind: "Norm", n: 1 }; this.history = []; }
    if (menu === "clrAll") this.ans = zero();
    this.menu = undefined;
    this.act("ac");
  }

  view(): View {
    const on = [this.unit === "Deg" ? "D" : this.unit === "Rad" ? "R" : "G"];
    if (this.held === "shift") on.push("S");
    if (this.held === "alpha") on.push("A");
    if (this.held === "sto") on.push("STO");
    if (this.held === "rcl") on.push("RCL");
    if (this.hyp) on.push("hyp");
    if (this.vars.M.v !== 0) on.push("M");
    if (this.notation.kind !== "Norm") on.push(this.notation.kind === "Fix" ? "FIX" : "SCI");
    if (this.menu) return { tokens: [], line: [MENUS[this.menu][0]], menu: MENUS[this.menu][1], on };
    const tokens = [...this.tokens], line = tokens.map(textOf);
    if (this.state === "error") return { tokens, line, error: this.error!.kind, on };
    if (this.replay > 0 && this.history.length) on.push("▲");
    if (this.replay < this.history.length - 1) on.push("▼");
    if (this.state === "result") return { tokens, line, result: this.shown(), on };
    const full = this.tokens.length >= MAX_STEPS - 7;
    return { tokens, line, cursor: { at: this.cursor, style: this.insert ? "insert" : full ? "full" : "over" }, result: this.tokens.length ? undefined : { main: "0" }, on };
  }
  private shown(): Shown {
    const { value, look, notation } = this, decimal = () => formatNumber(value.v, notation);
    switch (look.as) {
      case "eng": return formatEng(value.v, look.offset);
      case "decimal": return decimal();
      case "mixed": case "improper": return formatFraction(value, look.as === "improper") ?? decimal();
      case "dms": return formatDms(value.v) ?? decimal();
      default: return (value.dms ? formatDms(value.v) : formatFraction(value, false)) ?? decimal();
    }
  }

  save(): string {
    const { unit, notation, ans, vars, history } = this;
    return JSON.stringify({ unit, notation, ans, vars, history } satisfies Saved);
  }
  /** Ignores anything it can't read. */
  load(json: string | null): void {
    try {
      const s = JSON.parse(json ?? "") as Saved;
      if (!["Deg", "Rad", "Gra"].includes(s.unit) || !["Norm", "Fix", "Sci"].includes(s.notation.kind) || !(s.notation.n >= 0 && s.notation.n <= 9)) return;
      if (!isValue(s.ans) || !LETTERS.every((l) => isValue(s.vars[l])) || !s.history.every((h) => isValue(h.value) && Array.isArray(h.tokens))) return;
      Object.assign(this, { unit: s.unit, notation: s.notation, ans: s.ans, vars: s.vars, history: s.history });
      this.replay = this.history.length;
    } catch { /* Nothing saved yet. */ }
  }
}
