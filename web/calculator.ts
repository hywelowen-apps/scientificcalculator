/** What the keys do. It knows nothing about the page, so the tests can press keys directly. */
import { CalcError, isToken, run, textOf, type ErrorKind, type Unit, type Value } from "./engine.ts";
import { formatDms, formatEng, formatFraction, formatNumber, toFraction, type Notation, type Shown } from "./format.ts";

export interface Key { id: string; label: string; does: string; shift?: string; shiftDoes?: string }
const k = (id: string, label: string, does: string, shift?: string, shiftDoes?: string): Key => ({ id, label, does, ...(shift && { shift, shiftDoes }) });

/** Both blocks have five columns. */
export const FUNCTION_KEYS: Key[] = [
  k("shift", "SHIFT", "shift"), k("left", "◀", "left"), k("right", "▶", "right"), k("up", "▲", "up"), k("down", "▼", "down"),
  k("mode", "MODE", "mode"), k("eng", "ENG", "eng", "←", "engBack"), k("sd", "S⇔D", "sd", "a b/c", "improper"), k("abs", "Abs", "abs"), k("hyp", "hyp", "hyp"),
  k("sin", "sin", "sin", "sin⁻¹", "asin"), k("cos", "cos", "cos", "cos⁻¹", "acos"), k("tan", "tan", "tan", "tan⁻¹", "atan"), k("log", "log", "log", "10ˣ", "pow10"), k("ln", "ln", "ln", "eˣ", "exp"),
  k("sq", "x²", "sq"), k("cu", "x³", "cu", "³√", "cbrt"), k("pow", "xʸ", "^", "ˣ√", "xrt"), k("inv", "x⁻¹", "inv", "x!", "!"), k("sqrt", "√", "sqrt"),
  k("frac", "a/b", "frac"), k("neg", "(−)", "neg"), k("dms", "° ′ ″", "dms"), k("open", "(", "(", "%", "%"), k("close", ")", ")"),
];
export const NUMBER_KEYS: Key[] = [
  k("7", "7", "7"), k("8", "8", "8"), k("9", "9", "9", "CLR", "clr"), k("del", "DEL", "del", "INS", "ins"), k("ac", "AC", "ac"),
  k("4", "4", "4"), k("5", "5", "5"), k("6", "6", "6"), k("mul", "×", "*", "nPr", "npr"), k("div", "÷", "/", "nCr", "ncr"),
  k("1", "1", "1"), k("2", "2", "2"), k("3", "3", "3"), k("add", "+", "+"), k("sub", "−", "-"),
  k("0", "0", "0"), k("dot", ".", ".", "e", "ce"), k("exp", "×10ˣ", "E", "π", "pi"), k("ans", "Ans", "Ans", "D/R▸", "drg"), k("eq", "=", "="),
];
const KEYS = new Map([...FUNCTION_KEYS, ...NUMBER_KEYS].map((key) => [key.id, key]));

/** After a result, these carry on from it; anything else starts afresh. */
const CONTINUES = new Set(["+", "-", "*", "/", "^", "xrt", "sq", "cu", "inv", "!", "npr", "ncr", "ud", "ur"]);
const MAX_STEPS = 79;
const MAX_HISTORY = 30;

type Menu = "angle" | "notation" | "fix" | "sci" | "norm" | "drg" | "clr";
/** Each option is a key that chooses it, and what it does. */
const MENUS: Record<Menu, { title: string; options: [string, string][] }> = {
  angle: { title: "Angle unit", options: [["1", "Degrees"], ["2", "Radians"], ["mode", "Number format…"]] },
  notation: { title: "Number format", options: [["1", "Fixed decimal places…"], ["2", "Significant digits…"], ["3", "Normal…"], ["mode", "Close"]] },
  fix: { title: "Decimal places", options: [..."0123456789"].map((d) => [d, ""]) },
  sci: { title: "Significant digits (0 for 10)", options: [..."0123456789"].map((d) => [d, ""]) },
  norm: { title: "Use powers of ten for", options: [["1", "Numbers below 0.01"], ["2", "Numbers below 0.000000001"]] },
  drg: { title: "The value is in", options: [["1", "Degrees"], ["2", "Radians"]] },
  clr: { title: "Clear everything, including settings and history?", options: [["eq", "Clear"], ["ac", "Cancel"]] },
};

interface Entry { tokens: string[]; value: Value }
interface Saved { unit: Unit; notation: Notation; ans: Value; history: Entry[] }
type Look = { as: "auto" | "decimal" | "mixed" | "improper" | "dms" } | { as: "eng"; offset: number };

export interface View {
  /** What has been typed, as keys and as text. */
  tokens: string[];
  line: string[];
  cursor?: { at: number; style: "over" | "insert" | "full" };
  /** `current` is the key of the option in use. */
  menu?: { title: string; options: [string, string][]; current?: string };
  result?: Shown;
  error?: ErrorKind;
  errorAt?: number;
  on: string[];
}

const zero = (): Value => ({ v: 0, f: [0, 1] });
const isValue = (x: unknown): x is Value => typeof x === "object" && x !== null && Number.isFinite((x as Value).v);

export class Calculator {
  unit: Unit = "Deg";
  notation: Notation = { kind: "Norm", n: 1 };
  ans: Value = zero();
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
  private held: "shift" | undefined;
  private hyp = false;
  private menu: Menu | undefined;

  press(id: string): void {
    const key = KEYS.get(id);
    if (!key) return;
    const held = this.held;
    this.held = undefined;
    if (this.menu) return this.choose(key);

    const does = held && key.shiftDoes ? key.shiftDoes : key.does;
    if (does === "shift") { this.held = held ? undefined : "shift"; return; }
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
      case "%": return this.percent();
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
      const out = run(this.tokens, { unit: this.unit, ans: this.ans });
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
  /** Works out the input as a percentage. After a result, it uses that result. */
  private percent(): void {
    if (this.state === "result") { this.ans = this.value; this.edit(["Ans"], 1); }
    if (!this.tokens.length) return;
    // Replaces an earlier %, when a replayed calculation is edited.
    const tokens = this.tokens.at(-1) === "%" ? this.tokens.slice(0, -1) : this.tokens;
    this.edit([...tokens, "%"], tokens.length + 1);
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
    if (menu === "clr") { if (key.id === "eq") this.clear(); return; }
    if (n < 0) return;
    const pick = <T>(options: T[]) => options[n - 1];
    if (menu === "fix" || menu === "sci") { this.notation = { kind: menu === "fix" ? "Fix" : "Sci", n }; this.menu = undefined; return; }
    if (n < 1 || n > 3) return;
    if (menu === "angle" && n < 3) { this.unit = n === 1 ? "Deg" : "Rad"; this.menu = undefined; }
    else if (menu === "notation") this.menu = pick<Menu>(["fix", "sci", "norm"]);
    else if (menu === "norm" && n < 3) { this.notation = { kind: "Norm", n }; this.menu = undefined; }
    else if (menu === "drg" && n < 3) { this.menu = undefined; if (this.state !== "error") this.type(n === 1 ? "ud" : "ur"); }
  }
  private clear(): void {
    this.unit = "Deg";
    this.notation = { kind: "Norm", n: 1 };
    this.history = [];
    this.ans = zero();
    this.menu = undefined;
    this.act("ac");
  }

  view(): View {
    const on: string[] = [this.unit];
    if (this.held === "shift") on.push("SHIFT");
    if (this.hyp) on.push("hyp");
    if (this.notation.kind !== "Norm") on.push(`${this.notation.kind} ${this.notation.n}`);
    const tokens = [...this.tokens], line = tokens.map(textOf);
    if (this.menu) return { tokens, line, menu: { ...MENUS[this.menu], ...this.current(this.menu) }, on };
    if (this.state === "error") return { tokens, line, error: this.error!.kind, errorAt: Math.min(this.error!.at, tokens.length), on };
    if (this.replay > 0 && this.history.length) on.push("▲");
    if (this.replay < this.history.length - 1) on.push("▼");
    if (this.state === "result") return { tokens, line, result: this.shown(), on };
    const full = this.tokens.length >= MAX_STEPS - 7;
    return { tokens, line, cursor: { at: this.cursor, style: this.insert ? "insert" : full ? "full" : "over" }, result: this.tokens.length ? undefined : { main: "0" }, on };
  }
  private current(menu: Menu): { current?: string } {
    const { kind, n } = this.notation;
    if (menu === "angle") return { current: { Deg: "1", Rad: "2" }[this.unit] };
    if (menu === "notation") return { current: { Fix: "1", Sci: "2", Norm: "3" }[kind] };
    return menu === kind.toLowerCase() ? { current: String(n) } : {};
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
    const { unit, notation, ans, history } = this;
    return JSON.stringify({ unit, notation, ans, history } satisfies Saved);
  }
  /** Ignores anything it can't read. */
  load(json: string | null): void {
    try {
      const s = JSON.parse(json ?? "") as Saved;
      if (!["Norm", "Fix", "Sci"].includes(s.notation.kind) || !(s.notation.n >= 0 && s.notation.n <= 9) || !isValue(s.ans) || !Array.isArray(s.history)) return;
      const history = s.history.filter((h) => isValue(h.value) && Array.isArray(h.tokens) && h.tokens.every(isToken));
      Object.assign(this, { unit: s.unit === "Rad" ? "Rad" : "Deg", notation: s.notation, ans: s.ans, history });
      this.replay = this.history.length;
    } catch { /* Nothing saved yet. */ }
  }
}
