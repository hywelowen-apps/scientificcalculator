import "./style.css";
import { Calculator, FUNCTION_KEYS, NUMBER_KEYS, SCHEMES, type Key, type Scheme, type Setting } from "./calculator.ts";
import { layout, layoutResult, type Box, type Mark } from "./layout.ts";
import { CONSTANTS, type ErrorKind } from "./engine.ts";

const STORE = "scientific-calculator";
const calculator = new Calculator();
const $ = (id: string) => document.getElementById(id)!;
try { calculator.load(localStorage.getItem(STORE)); } catch { /* Storage is blocked. */ }

const NAMES: Record<string, string> = {
  abs: "absolute value", cu: "cubed", inv: "reciprocal", up: "previous calculation", down: "next calculation", left: "cursor left", right: "cursor right",
  frac: "fraction", sqrt: "square root", sq: "squared", pow: "to the power", neg: "negative", dms: "degrees, minutes, seconds", hyp: "hyperbolic",
  eng: "engineering notation", sd: "fraction or decimal", exp: "times ten to the power", mul: "multiply", div: "divide", add: "plus", sub: "minus", eq: "equals",
  dot: "decimal point", del: "delete", ac: "all clear", open: "open bracket", close: "close bracket", ans: "last answer",
};
const KINDS: Record<string, string> = {
  shift: "shift", up: "move", down: "move", left: "move", right: "move", mode: "move", del: "danger", ac: "danger", eq: "equals", mul: "sign", div: "sign", add: "sign", sub: "sign",
};
const ICONS: Record<string, string> = {
  sqrt: '<path d="M3 13.500l2.800-1.300L10 20 14 4.500h7"/>',
  frac: '<rect x="8.500" y="2.500" width="7" height="6" rx="1"/><path d="M5 12h14"/><rect x="8.500" y="15.500" width="7" height="6" rx="1"/>',
  up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  del: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.500l5 5M17 9.500l-5 5"/>',
};
/** Real superscripts stay readable and keep every label on the same line. */
const RAISED: Record<string, string> = { "⁻": "−", "¹": "1", "²": "2", "³": "3", "ˣ": "x", "ʸ": "y" };
function button(key: Key, group: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.key = key.id;
  b.className = `${KINDS[key.id] ?? group}${key.shift ? " has-shift" : ""}`;
  for (const [name, label] of [["main", key.label], ["shifted", key.shift]] as const) {
    if (!label) continue;
    const s = document.createElement("span");
    s.className = name;
    if (name === "main" && ICONS[key.id]) s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[key.id]}</svg>`;
    else write(s, label);
    b.append(s);
  }
  return b;
}
function write(el: Element, label: string): void {
  el.replaceChildren(...[...label.matchAll(/_(.)|[⁻¹²³ˣʸ]+|[^_⁻¹²³ˣʸ]+/g)].map(([part, sub]) => {
    const raised = part.replace(/./g, (c) => RAISED[c] ?? "");
    if (!sub && !raised) return part;
    const small = document.createElement(sub ? "sub" : "sup");
    small.textContent = sub ?? raised;
    return small;
  }));
}
/** Writes the SHIFT labels, which change with the units of the constants. */
let labelled: boolean | undefined;
function labelKeys(): void {
  if (labelled === calculator.nuclear) return;
  labelled = calculator.nuclear;
  for (const key of [...FUNCTION_KEYS, ...NUMBER_KEYS]) {
    const b = document.querySelector(`:is(#functions, #numbers) [data-key="${key.id}"]`)!, shifted = calculator.shifted(key);
    b.ariaLabel = (NAMES[key.id] ?? key.label) + (shifted ? `, shift ${CONSTANTS[shifted.does]?.name ?? shifted.label}` : "");
    if (shifted) write(b.querySelector(".shifted")!, shifted.label);
  }
}
$("functions").append(...FUNCTION_KEYS.map((key) => button(key, "function")));
$("numbers").append(...NUMBER_KEYS.map((key) => button(key, "number")));

const PROBLEMS: Record<ErrorKind, string> = {
  Math: "Can’t work this out: a value is out of range, or something is divided by zero.",
  Syntax: "Something is missing or out of place here.",
  Stack: "Too many brackets inside each other.",
};
const escape = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Text sits 3.5 below the middle of its line, so that digits are centred. */
const markup = ({ items }: Box) => items.map((i) => "ch" in i
  ? `<text class="${i.kind}" x="${i.x.toFixed(2)}" y="${(i.y + 3.5 * i.s).toFixed(2)}" font-size="${(10 * i.s).toFixed(2)}">${escape(i.ch)}</text>`
  : `<path class="${i.kind}" transform="translate(${i.x.toFixed(2)} ${i.y.toFixed(2)}) scale(${i.s.toFixed(3)})" d="${i.line}"/>`).join("");
const squiggle = ({ x, y, s }: Mark) => `<path class="squiggle" d="M${x} ${y + 5.4 * s}q.75 -1.500 1.500 0t1.500 0t1.500 0t1.500 0"/>`;

/** Fills one of the two drawings. The larger one unit is on the screen, the larger the text; it shrinks when there isn't room. */
function place(svg: Element, b: Box, extra: string, unit: number, right: boolean, follow?: Mark): void {
  const { width, height } = svg.getBoundingClientRect();
  if (!width || !height) return;
  const pad = 1.2, tall = b.up + b.down + pad * 2;
  const scale = Math.min(unit, height / tall, right ? width / (b.w + 1) : Infinity), across = width / scale, high = height / scale;
  let from = right ? b.w - across : 0;
  if (!right && follow) {
    scroll = Math.max(0, Math.min(Math.max(scroll, follow.x + 3 - across), follow.x - 3, Math.max(b.w + 3 - across, 0)));
    from = scroll;
  } else if (!right) scroll = 0;
  svg.setAttribute("viewBox", `${from.toFixed(2)} ${(right ? b.down + pad - high : -b.up - pad).toFixed(2)} ${across.toFixed(2)} ${high.toFixed(2)}`);
  svg.innerHTML = markup(b) + extra;
  if (!right) $("screen").dataset.more = `${from > 0.5 ? "left " : ""}${b.w - from > across + 0.5 ? "right" : ""}`;
}

const light = matchMedia("(prefers-color-scheme: light)");
/** index.html does the same before the page first appears. */
const resolve = (scheme: Scheme) => (scheme === "auto" ? (light.matches ? "light" : "dark") : scheme);
function colour(): void {
  const root = document.documentElement, scheme = resolve(calculator.scheme);
  if (root.dataset.scheme === scheme && root.dataset.ready) return;
  root.dataset.scheme = scheme;
  root.dataset.ready = "true";
  document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content = getComputedStyle(root).getPropertyValue("--page").trim();
}
light.addEventListener("change", () => draw());

const SETTINGS: Record<Setting, string> = { unit: "Angle unit", constants: "Constants", notation: "Number format" };
const say = (text: string) => ({ Deg: "degrees", Rad: "radians", Sci: "scientific, SI units", MeV: "nuclear, MeV" })[text] ?? text.replace("Fix", "decimal places").replace("Sig", "significant digits").replace("Norm", "normal");

let scroll = 0;
function draw(): void {
  labelKeys();
  colour();
  const view = calculator.view(), { menu, error, on } = view;
  $("menu").hidden = !menu;
  if (menu) {
    const title = document.createElement("h2");
    title.textContent = menu.title;
    $("menu").className = menu.look ?? "";
    $("menu").ariaLabel = menu.title;
    $("menu").replaceChildren(title, ...menu.options.map(([key, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.key = key;
      const hint = document.createElement("kbd");
      hint.textContent = { mode: "MODE", eq: "=", ac: "AC" }[key] ?? key;
      if (menu.look === "schemes" && key !== "ac") {
        const swatch = document.createElement("span");
        swatch.className = "swatch";
        swatch.dataset.scheme = resolve(SCHEMES[Number(key) - 1]!);
        swatch.append(...[1, 2, 3].map(() => document.createElement("i")));
        b.append(swatch);
      }
      b.append(label, hint);
      if (key === menu.current) b.ariaCurrent = "true";
      return b;
    }));
  }
  $("screen").dataset.state = menu ? "menu" : error ? "error" : view.result && !view.cursor ? "result" : "edit";
  $("problem").textContent = error ? PROBLEMS[error] : "";
  for (const [setting, text] of Object.entries(view.settings) as [Setting, string][]) {
    const b = document.querySelector<HTMLElement>(`[data-setting=${setting}]`)!;
    b.textContent = text;
    b.dataset.on = text;
    b.ariaLabel = `${SETTINGS[setting]}: ${say(text)}`;
  }
  $("flags").replaceChildren(...on.map((label) => {
    const s = document.createElement("span");
    s.textContent = label;
    s.dataset.on = label;
    return s;
  }));
  document.body.dataset.held = on.includes("SHIFT") ? "shift" : "";
  for (const id of ["shift", "hyp"]) document.querySelector(`#functions [data-key=${id}]`)!.classList.toggle("held", on.includes(id === "hyp" ? id : id.toUpperCase()));

  $("about").textContent = "";
  const input = layout(view.tokens), unit = $("screen").clientWidth / 125;
  let extra = "", follow: Mark | undefined;
  if (view.cursor) {
    const m = follow = input.marks.get(view.cursor.at)!;
    extra = `<rect class="cursor${view.cursor.full ? " full" : ""}" x="${m.x - 0.35}" y="${m.y - 5 * m.s}" width=".8" height="${10 * m.s}"/>`;
    // Says what the constant just before the cursor is, and its unit.
    const constant = CONSTANTS[view.tokens[view.cursor.at - 1] ?? ""];
    if (constant) {
      $("about").className = constant.nuclear ? "nuclear" : "";
      $("about").textContent = `${constant.name}, ${constant.unit}`;
    }
  } else if (error) extra = squiggle(follow = input.marks.get(view.errorAt!)!);
  place($("expression"), input, extra, unit, false, follow);
  if (view.result) place($("result"), layoutResult(view.result), "", unit * 1.7, true);
  else $("result").innerHTML = "";
}
/** Read out after = and in menus, but not after every key. */
function announce(): void {
  const view = calculator.view();
  if (view.menu) $("spoken").textContent = `${view.menu.title}: ${view.menu.options.map(([key, label]) => `${key} ${label}`).join(", ")}`;
  else if (view.error) $("spoken").textContent = `${view.error} error. ${PROBLEMS[view.error]}`;
  else if (view.result && !view.cursor) {
    const main = view.result.main.split("⌟"), whole = main.length === 3 ? `${main.shift()} ` : "";
    $("spoken").textContent = `${view.line.join("")} = ${whole}${main.join("/")}${view.result.exp ? ` × 10^${view.result.exp}` : ""}`;
  }
}

function save(): void { try { localStorage.setItem(STORE, calculator.save()); } catch { /* Storage is blocked. */ } }
function press(id: string): void {
  calculator.press(id);
  draw();
  announce();
  save();
}
function change(setting: Setting): void {
  calculator.tap(setting);
  draw();
  if (calculator.view().menu) announce();
  else $("spoken").textContent = say(calculator.view().settings[setting]);
  save();
}
/** Moves the cursor to the nearest place to a tap on the expression. */
function pointAt(e: PointerEvent): void {
  const svg = $("expression"), area = svg.getBoundingClientRect(), [left, top, width, height] = (svg.getAttribute("viewBox") ?? "0 0 0 0").split(" ").map(Number) as [number, number, number, number];
  const x = left + ((e.clientX - area.x) / area.width) * width, y = top + ((e.clientY - area.y) / area.height) * height;
  let best = -1, nearest = Infinity;
  for (const [i, m] of layout(calculator.view().tokens).marks) {
    const away = Math.hypot(x - m.x, y - m.y);
    if (away < nearest) [best, nearest] = [i, away];
  }
  const { cursor } = calculator.view();
  if (best < 0 || cursor?.at === best) return;
  calculator.point(best);
  navigator.vibrate?.(5);
  draw();
}
$("expression").addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  ($("expression") as Element).setPointerCapture(e.pointerId);
  pointAt(e);
});
// Dragging moves the cursor along, and scrolls a long expression at its edges.
$("expression").addEventListener("pointermove", (e) => { if (e.buttons & 1) pointAt(e); });

const idOf = (e: Event) => (e.target as Element).closest<HTMLElement>("button")?.dataset.key;
const settingOf = (e: Event) => (e.target as Element).closest<HTMLElement>("[data-setting]")?.dataset.setting as Setting | undefined;
const body = $("calculator");
body.addEventListener("pointerdown", (e) => {
  const id = idOf(e), setting = settingOf(e);
  if ((!id && !setting) || e.button !== 0) return;
  navigator.vibrate?.(8);
  if (id) press(id); else change(setting!);
});
// Keeps a clicked key from taking the focus, which would make Enter press it again instead of =.
body.addEventListener("mousedown", (e) => e.preventDefault());
// Screen readers and the keyboard click without a pointer.
body.addEventListener("click", (e) => { const id = idOf(e), setting = settingOf(e); if (e.detail !== 0) return; if (id) press(id); else if (setting) change(setting); });
body.addEventListener("contextmenu", (e) => e.preventDefault());

const TYPED: Record<string, string> = {
  "*": "mul", x: "mul", "/": "div", "+": "add", "-": "sub", ".": "dot", "(": "open", ")": "close", "^": "pow", "=": "eq", Enter: "eq",
  Backspace: "del", Delete: "del", Escape: "ac", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
  e: "exp", s: "sin", c: "cos", t: "tan", l: "ln", g: "log", r: "sqrt", h: "hyp", a: "ans", f: "frac", d: "sd",
  "!": "shift inv", "%": "shift open", p: "shift exp", "|": "abs",
};
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as Element, onButton = e.key === "Enter" && target.matches?.("button:focus-visible");
  const ids = /^\d$/.test(e.key) ? e.key : TYPED[e.key];
  if (!ids || onButton) return;
  e.preventDefault();
  for (const id of ids.split(" ")) {
    press(id);
    const el = document.querySelector(`:is(#functions, #numbers) [data-key="${id}"]`);
    el?.classList.add("down");
    setTimeout(() => el?.classList.remove("down"), 110);
  }
});

new ResizeObserver(draw).observe($("screen"));
if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js").catch(() => {});
