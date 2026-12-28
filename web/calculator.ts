/** What the keys do. It knows nothing about the page, so the tests can press keys directly. */
import { CalcError, CONSTANTS, isDigit, isName, isToken, POSTFIX, run, symbolAt, textOf, type ErrorKind, type Unit, type Value } from "./engine.ts";
import { formatDms, formatEng, formatFraction, formatNumber, toFraction, type Notation, type Shown } from "./format.ts";

export interface Key { id: string; label: string; does: string; shift?: string; shiftDoes?: string }
const k = (id: string, label: string, does: string, shift?: string, shiftDoes?: string): Key => ({ id, label, does, ...(shift && { shift, shiftDoes }) });

/** Both blocks have five columns. In a label, _ comes before a subscript. */
export const FUNCTION_KEYS: Key[] = [
  k("shift", "SHIFT", "shift"), k("left", "◀", "left"), k("right", "▶", "right"), k("up", "▲", "up"), k("down", "▼", "down"),
  k("mode", "MODE", "mode"), k("eng", "ENG", "eng", "←", "engBack"), k("sd", "S⇔D", "sd", "a b/c", "improper"), k("abs", "Abs", "abs"), k("hyp", "hyp", "hyp"),
  k("sin", "sin", "sin", "sin⁻¹", "asin"), k("cos", "cos", "cos", "cos⁻¹", "acos"), k("tan", "tan", "tan", "tan⁻¹", "atan"), k("log", "log", "log", "10ˣ", "pow10"), k("ln", "ln", "ln", "eˣ", "exp"),
  k("sqrt", "√", "sqrt"), k("sq", "x²", "sq"), k("cu", "x³", "cu", "³√", "cbrt"), k("pow", "xʸ", "^", "ˣ√", "xrt"), k("inv", "x⁻¹", "inv", "x!", "!"),
  k("frac", "a/b", "frac"), k("neg", "(−)", "neg"), k("dms", "° ′ ″", "dms"), k("open", "(", "(", "%", "%"), k("close", ")", ")"),
];
export const NUMBER_KEYS: Key[] = [
  k("7", "7", "7", "c", "#c"), k("8", "8", "8", "h", "#h"), k("9", "9", "9", "ħ", "#hbar"), k("del", "DEL", "del"), k("ac", "AC", "ac", "CLR", "clr"),
  k("4", "4", "4", "q_e", "#qe"), k("5", "5", "5", "k_B", "#kB"), k("6", "6", "6", "N_A", "#NA"), k("mul", "×", "*", "m_e", "#me"), k("div", "÷", "/", "m_p", "#mp"),
  k("1", "1", "1", "G", "#G"), k("2", "2", "2", "ε_0", "#eps0"), k("3", "3", "3", "μ_0", "#mu0"), k("add", "+", "+", "m_n", "#mn"), k("sub", "−", "-", "u", "#u"),
  k("0", "0", "0"), k("dot", ".", ".", "e", "ce"), k("exp", "×10ˣ", "E", "π", "pi"), k("ans", "Ans", "Ans", "D/R▸", "drg"), k("eq", "=", "="),
];
/** What the constant keys give in nuclear units. */
const NUCLEAR: Record<string, string> = {
  "#c": "#MeV.hbarc", "#h": "#MeV.h", "#hbar": "#MeV.hbar", "#qe": "#MeV.alpha", "#kB": "#MeV.kB", "#NA": "#MeV.NA", "#me": "#MeV.me", "#mp": "#MeV.mp",
  "#G": "#MeV.md", "#eps0": "#MeV.ma", "#mu0": "#MeV.muN", "#mn": "#MeV.mn", "#u": "#MeV.u",
};
const KEYS = new Map([...FUNCTION_KEYS, ...NUMBER_KEYS].map((key) => [key.id, key]));

/** After a result, these carry on from it; anything else starts afresh. */
const CONTINUES = new Set(["+", "-", "*", "/", "^", "xrt", "sq", "cu", "inv", "!", "ud", "ur"]);
/** Whether a value ends with this token, so that a fraction bar can go after it. */
const endsValue = (t: string | undefined) => t !== undefined && (isDigit(t) || isName(t) || t === ")" || t === "dms" || POSTFIX.has(t));
const MAX_STEPS = 79;
const MAX_HISTORY = 30;

/** Colour schemes. "auto" is light or dark, as the device is. */
export const SCHEMES = ["auto", "dark", "light", "black", "ocean", "sepia"] as const;
export type Scheme = (typeof SCHEMES)[number];

type Menu = "angle" | "colours" | "constants" | "notation" | "fix" | "sci" | "norm" | "drg" | "clr";
/** How a menu is laid out, when it isn't a plain list. */
type MenuLook = "pairs" | "digits" | "schemes";
/** Each option is a key that chooses it, and what it does. */
const MENUS: Record<Menu, { title: string; options: [string, string][]; look?: MenuLook }> = {
  angle: { title: "Mode", options: [["1", "Degrees"], ["2", "Radians"], ["3", "Constants…"], ["4", "Colours…"], ["mode", "Number format…"]], look: "pairs" },
  colours: { title: "Colours", options: [["ac", "Done"], ["1", "Automatic"], ["2", "Dark"], ["3", "Light"], ["4", "Black"], ["5", "Ocean"], ["6", "Sepia"]], look: "schemes" },
  constants: { title: "Units of the constants", options: [["1", "Scientific (SI: kg, m, s, J)"], ["2", "Nuclear (MeV, fm)"], ["mode", "Back"]] },
  notation: { title: "Number format", options: [["1", "Fixed decimal places…"], ["2", "Significant digits…"], ["3", "Normal…"], ["mode", "Close"]] },
  fix: { title: "Decimal places", look: "digits", options: [..."0123456789"].map((d) => [d, ""]) },
  sci: { title: "Significant digits (0 for 10)", look: "digits", options: [..."0123456789"].map((d) => [d, ""]) },
  norm: { title: "Use powers of ten for", options: [["1", "Numbers below 0.01"], ["2", "Numbers below 0.000000001"]] },
  drg: { title: "The value is in", options: [["1", "Degrees"], ["2", "Radians"]] },
  clr: { title: "Clear everything, including settings and history?", options: [["eq", "Clear"], ["ac", "Cancel"]] },
};

interface Entry { tokens: string[]; value: Value }
interface Saved { unit: Unit; nuclear?: boolean; scheme?: Scheme; notation: Notation; ans: Value; history: Entry[] }
type Look = { as: "auto" | "decimal" | "mixed" | "improper" | "dms" } | { as: "eng"; offset: number };

/** The settings that can be changed by tapping them on the screen. */
export type Setting = "unit" | "constants" | "notation";

export interface View {
  /** What has been typed, as keys and as text. */
  tokens: string[];
  line: string[];
  cursor?: { at: number; full: boolean };
  /** `current` is the key of the option in use. */
  menu?: { title: string; options: [string, string][]; look?: MenuLook; current?: string };
  result?: Shown;
  error?: ErrorKind;
  errorAt?: number;
  /** What the three settings at the top of the screen say. */
  settings: Record<Setting, string>;
  on: string[];
}

const zero = (): Value => ({ v: 0, f: [0, 1] });
const isValue = (x: unknown): x is Value => typeof x === "object" && x !== null && Number.isFinite((x as Value).v);

export class Calculator {
  unit: Unit = "Deg";
  /** Whether the constant keys give MeV and fm instead of SI units. */
  nuclear = false;
  scheme: Scheme = "dark";
  notation: Notation = { kind: "Norm", n: 1 };
  ans: Value = zero();
  history: Entry[] = [];

  private tokens: string[] = [];
  private cursor = 0;
  private state: "edit" | "result" | "error" = "edit";
  private value: Value = zero();
  private look: Look = { as: "auto" };
  private error: CalcError | undefined;
  private markup = false;
  private replay = 0;
  private held: "shift" | undefined;
  private hyp = false;
  private menu: Menu | undefined;

  /** What a key does and shows after SHIFT, which for constants depends on their units. */
  shifted(key: Key): { label: string; does: string } | undefined {
    if (!key.shift || !key.shiftDoes) return undefined;
    const does = this.nuclear ? NUCLEAR[key.shiftDoes] : undefined, c = CONSTANTS[does ?? ""];
    return does && c ? { label: c.symbol + (c.sub && `_${c.sub}`), does } : { label: key.shift, does: key.shiftDoes };
  }

  press(id: string): void {
    const key = KEYS.get(id);
    if (!key) return;
    const held = this.held;
    this.held = undefined;
    if (this.menu) return this.choose(key);

    const does = (held && this.shifted(key)?.does) || key.does;
    if (does === "shift") { this.held = held ? undefined : "shift"; return; }
    if (does === "hyp") { this.hyp = !this.hyp; return; }
    const hyp = this.hyp && /^a?(sin|cos|tan)$/.test(does);
    this.hyp = false;
    this.act(hyp ? `${does}h` : does);
  }

  private act(does: string): void {
    // Only AC and the arrows work while an error is showing.
    if (this.state === "error" && !["ac", "clr", "left", "right"].includes(does)) return;
    switch (does) {
      case "ac": this.edit([], 0); this.replay = this.history.length; return;
      case "mode": this.menu = "angle"; return;
      case "clr": this.menu = "clr"; return;
      case "drg": this.menu = "drg"; return;
      case "left": case "right": return this.move(does === "left" ? -1 : 1);
      case "up": case "down": if (!this.acrossBar(does)) this.back(does === "up" ? -1 : 1); return;
      case "del": return this.remove();
      case "=": if (this.state === "result") this.edit(this.tokens, 0); return this.execute();
      case "%": return this.percent();
      case "eng": case "engBack": {
        if (this.state !== "result") return;
        const step = does === "eng" ? -1 : 1, look = this.look;
        this.look = { as: "eng", offset: look.as === "eng" ? look.offset + step : step === 1 ? 1 : 0 };
        return;
      }
      case "sd": if (this.state === "result") this.switchLook("frac"); return;
      case "dms": if (this.state === "result") return this.switchLook(does); break;
      case "frac": return this.fraction(1);
      case "improper":
        // Converts an answer that is a fraction. Otherwise it starts a mixed one.
        if (this.state === "result" && (this.value.f ? this.value.f[1] !== 1 : toFraction(this.value.v))) return this.switchLook(does);
        return this.fraction(2);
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
    if (this.tokens.length < MAX_STEPS) this.tokens.splice(this.cursor++, 0, token);
  }

  /** Adds a fraction bar, or two for a mixed fraction, with the cursor in the first part still to be filled in. */
  private fraction(bars: 1 | 2): void {
    if (this.state === "result") this.edit([], 0);
    const { tokens, cursor } = this, before = tokens[cursor - 1];
    // Moves on when the bar is already there.
    if (tokens[cursor] === "frac") { this.cursor++; return; }
    const filled = endsValue(before);
    const added: string[] = Array(bars).fill("frac");
    // Without brackets, 2^1/2 would mean (2^1)/2.
    const wrap = before === "^" || before === "xrt";
    if (tokens.length + bars + (wrap ? 2 : 0) > MAX_STEPS) return;
    tokens.splice(cursor, 0, ...(wrap ? ["(", ...added, ")"] : added));
    this.cursor += filled || wrap ? 1 : 0;
  }
  /** Up and down move between the top and bottom of the fraction that the cursor is in. */
  private acrossBar(way: "up" | "down"): boolean {
    if (this.state !== "edit") return false;
    const step = way === "down" ? 1 : -1;
    let i = way === "down" ? this.cursor : this.cursor - 1;
    while (isDigit(this.tokens[i]) || isName(this.tokens[i])) i += step;
    if (this.tokens[i] !== "frac") return false;
    this.cursor = way === "down" ? i + 1 : i;
    return true;
  }
  /** Puts the cursor before a token, for a tap on the screen. */
  point(at: number): void {
    if (this.menu || !this.tokens.length) return;
    this.edit(this.tokens, Math.max(0, Math.min(at, this.tokens.length)));
  }

  /** Changes a setting that has been tapped. With only two choices it switches; the number format opens its menu. */
  tap(setting: Setting): void {
    if (this.menu) return;
    if (setting === "unit") this.unit = this.unit === "Deg" ? "Rad" : "Deg";
    else if (setting === "constants") this.nuclear = !this.nuclear;
    else this.menu = "notation";
  }

  private edit(tokens: string[], cursor: number): void {
    this.state = "edit";
    this.tokens = [...tokens];
    this.cursor = cursor;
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
    // Deletes what is before the cursor. An empty fraction is deleted from its top.
    const before = this.tokens[this.cursor - 1];
    if (this.tokens[this.cursor] !== "frac" || endsValue(before) || before === "frac") {
      if (this.cursor === 0) return;
      this.cursor--;
    }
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
    if (key.id === "mode") { this.menu = menu === "colours" ? undefined : menu === "angle" ? "notation" : menu === "notation" ? undefined : "angle"; return; }
    if (menu === "clr") { if (key.id === "eq") this.clear(); return; }
    if (n < 0) return;
    const pick = <T>(options: T[]) => options[n - 1];
    if (menu === "fix" || menu === "sci") { this.notation = { kind: menu === "fix" ? "Fix" : "Sci", n }; this.menu = undefined; return; }
    // Stays open, so that schemes can be compared.
    if (menu === "colours") { this.scheme = SCHEMES[n - 1] ?? this.scheme; return; }
    if (menu === "angle" && n === 4) { this.menu = "colours"; return; }
    if (n < 1 || n > 3) return;
    if (menu === "angle" && n < 3) { this.unit = n === 1 ? "Deg" : "Rad"; this.menu = undefined; }
    else if (menu === "angle") this.menu = "constants";
    else if (menu === "constants" && n < 3) { this.nuclear = n === 2; this.menu = undefined; }
    else if (menu === "notation") this.menu = pick<Menu>(["fix", "sci", "norm"]);
    else if (menu === "norm" && n < 3) { this.notation = { kind: "Norm", n }; this.menu = undefined; }
    else if (menu === "drg" && n < 3) { this.menu = undefined; if (this.state !== "error") this.type(n === 1 ? "ud" : "ur"); }
  }
  /** Keeps the colours, which have nothing to do with calculating. */
  private clear(): void {
    this.unit = "Deg";
    this.nuclear = false;
    this.notation = { kind: "Norm", n: 1 };
    this.history = [];
    this.ans = zero();
    this.menu = undefined;
    this.act("ac");
  }

  view(): View {
    const { kind, n } = this.notation, on: string[] = [];
    // "Sig" rather than "Sci", which is what the constants say.
    const settings = { unit: this.unit, constants: this.nuclear ? "MeV" : "Sci", notation: kind === "Sci" ? `Sig ${n || 10}` : `${kind} ${n}` };
    if (this.held === "shift") on.push("SHIFT");
    if (this.hyp) on.push("hyp");
    const tokens = [...this.tokens], line = tokens.map((t, i) => { const c = CONSTANTS[t]; return c ? symbolAt(tokens, i) + c.sub : textOf(t); });
    if (this.menu) return { tokens, line, menu: { ...MENUS[this.menu], ...this.current(this.menu) }, settings, on };
    if (this.state === "error") return { tokens, line, error: this.error!.kind, errorAt: Math.min(this.error!.at, tokens.length), settings, on };
    if (this.replay > 0 && this.history.length) on.push("▲");
    if (this.replay < this.history.length - 1) on.push("▼");
    if (this.state === "result") return { tokens, line, result: this.shown(), settings, on };
    const full = this.tokens.length >= MAX_STEPS - 7;
    return { tokens, line, cursor: { at: this.cursor, full }, result: this.tokens.length ? undefined : { main: "0" }, settings, on };
  }
  private current(menu: Menu): { current?: string } {
    const { kind, n } = this.notation;
    if (menu === "angle") return { current: { Deg: "1", Rad: "2" }[this.unit] };
    if (menu === "colours") return { current: String(SCHEMES.indexOf(this.scheme) + 1) };
    if (menu === "constants") return { current: this.nuclear ? "2" : "1" };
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
    const { unit, nuclear, scheme, notation, ans, history } = this;
    return JSON.stringify({ unit, nuclear, scheme, notation, ans, history } satisfies Saved);
  }
  /** Ignores anything it can't read. */
  load(json: string | null): void {
    try {
      const s = JSON.parse(json ?? "") as Saved;
      if (!["Norm", "Fix", "Sci"].includes(s.notation.kind) || !(s.notation.n >= 0 && s.notation.n <= 9) || !isValue(s.ans) || !Array.isArray(s.history)) return;
      const history = s.history.filter((h) => isValue(h.value) && Array.isArray(h.tokens) && h.tokens.every(isToken));
      Object.assign(this, { unit: s.unit === "Rad" ? "Rad" : "Deg", nuclear: s.nuclear === true, scheme: SCHEMES.find((x) => x === s.scheme) ?? "dark", notation: s.notation, ans: s.ans, history });
      this.replay = this.history.length;
    } catch { /* Nothing saved yet. */ }
  }
}
