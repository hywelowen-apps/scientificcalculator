import "./style.css";
import { Calculator, FUNCTION_KEYS, NUMBER_KEYS, PAD_KEYS, TOP_KEYS, type Key } from "./calculator.ts";
import { layout, layoutResult, text, type Box } from "./layout.ts";

const STORE = "scientific-calculator";
/** The screen in dots. */
const WIDTH = 96, HEIGHT = 36;
const calculator = new Calculator();
const $ = (id: string) => document.getElementById(id)!;
try { calculator.load(localStorage.getItem(STORE)); } catch { /* Storage is blocked. */ }

const NAMES: Record<string, string> = {
  abs: "absolute value", cu: "cubed", inv: "reciprocal", logb: "log to a base", up: "previous calculation", down: "next calculation", left: "cursor left", right: "cursor right",
  frac: "fraction", sqrt: "square root", sq: "squared", pow: "to the power", neg: "negative", dms: "degrees, minutes, seconds", hyp: "hyperbolic",
  eng: "engineering notation", rcl: "recall", sd: "fraction or decimal", mplus: "add to memory", exp: "times ten to the power", mul: "multiply", div: "divide", add: "plus", sub: "minus", eq: "equals",
  dot: "decimal point", del: "delete", ac: "all clear", open: "open bracket", close: "close bracket", ans: "last answer",
};
function button(key: Key, kind: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = `key ${kind}`;
  wrap.dataset.key = key.id;
  const legend = document.createElement("span");
  legend.className = "legend";
  legend.ariaHidden = "true";
  for (const [label, colour] of [[kind === "oval" && key.label, `named ${key.id}`], [key.shift, "shifted"], [key.alpha, "alphaed"]] as const) {
    if (!label) continue;
    const s = document.createElement("span");
    s.className = colour;
    s.textContent = label;
    legend.append(s);
  }
  const b = document.createElement("button");
  b.type = "button";
  if (key.id === "frac") b.innerHTML = '<svg viewBox="0 0 12 16"><path d="M3 1h6v4.6H3zM3 10.4h6V15H3z"/><path d="M0 7.4h12v1.2H0z"/></svg>';
  else if (kind !== "oval") b.textContent = key.label;
  b.ariaLabel = (NAMES[key.id] ?? key.label) + (key.shift ? `, shift ${key.shift}` : "") + (key.alpha ? `, alpha ${key.alpha}` : "");
  wrap.append(legend, b);
  return wrap;
}
$("top").append(...TOP_KEYS.map((key, i) => button(key, i < 4 ? "oval" : "small")));
$("pad").append(...PAD_KEYS.map((key) => button(key, "arrow")));
$("functions").append(...FUNCTION_KEYS.map((key) => button(key, "small")));
$("numbers").append(...NUMBER_KEYS.map((key) => button(key, key.id === "del" || key.id === "ac" ? "big red" : "big")));

let blink = true;
let scroll = 0;
const path = ({ dots }: Box) => dots.map(([x, y]) => `M${x} ${y}h.9v.9h-.9z`).join("");
function place(id: string, b: Box, x: number, y: number, scale = 1): void {
  $(id).setAttribute("d", path(b));
  $(id).setAttribute("transform", `translate(${x} ${y}) scale(${scale})`);
}
function draw(): void {
  const view = calculator.view();
  const nothing = text("");
  let more: string[] = [];
  if (view.menu !== undefined || view.error) {
    const lines = view.error ? [`${view.error} ERROR`, "[AC]  :Cancel", "[◀][▶]:Goto"] : [view.line[0]!, view.menu!];
    place("expression", text(lines[0]!, 6), 1, 4);
    place("second", text(lines[1]!, 6), 1, 17);
    place("result", text(lines[2] ?? "", 6), 1, 28);
  } else {
    const result = view.result ? layoutResult(view.result) : nothing;
    const fit = Math.min(1, WIDTH / result.w), tall = view.result ? (result.up + result.down + 1) * fit : 0;
    place("second", nothing, 0, 0);
    place("result", result, WIDTH + 1 - result.w * fit, HEIGHT - (result.down + 1) * fit, fit);

    const input = layout(view.tokens), cursor = view.cursor && input.marks.get(view.cursor.at)!;
    const below = Math.max(input.down, cursor ? cursor[1] + 4 : 0);
    // Very tall inputs are shrunk to fit.
    const scale = Math.min(1, (HEIGHT - tall) / (input.up + below + 1)), across = WIDTH / scale;
    if (!cursor) scroll = 0;
    else {
      if (cursor[0] < scroll + 6) scroll = cursor[0] - 6;
      if (cursor[0] > scroll + across - 6) scroll = cursor[0] - across + 6;
      scroll = Math.max(0, Math.min(scroll, Math.max(input.w, cursor[0] + 6) - across));
      if (blink) {
        const [x, y] = cursor, { style } = view.cursor!;
        for (let i = 0; i < (style === "insert" ? 9 : 5); i++) {
          if (style === "over") input.dots.push([x + i, y + 4]);
          else if (style === "insert") input.dots.push([x - 1, y - 4 + i]);
          else for (let j = -3; j <= 3; j++) input.dots.push([x + i, y + j]);
        }
      }
    }
    place("expression", input, -scroll * scale, input.up * scale, scale);
    more = [...(scroll > 0 ? ["◀"] : []), ...(input.w - 1 > scroll + across ? ["▶"] : [])];
  }
  for (const el of document.querySelectorAll<HTMLElement>("#lights span")) el.classList.toggle("on", view.on.includes(el.textContent!) || more.includes(el.textContent!));
  document.body.dataset.held = view.on.includes("S") ? "shift" : view.on.includes("A") || view.on.includes("STO") || view.on.includes("RCL") ? "alpha" : "";
}
/** Read out after = and in menus, but not after every key. */
function announce(): void {
  const view = calculator.view();
  if (view.error) $("spoken").textContent = `${view.error} error`;
  else if (view.menu !== undefined) $("spoken").textContent = `${view.line[0]} ${view.menu}`;
  else if (view.result && !view.cursor) $("spoken").textContent = `${view.line.join("")} = ${view.result.main}${view.result.exp ? ` × 10^${view.result.exp}` : ""}`;
}

function press(id: string): void {
  calculator.press(id);
  blink = true;
  draw();
  announce();
  try { localStorage.setItem(STORE, calculator.save()); } catch { /* Storage is blocked. */ }
}
const idOf = (e: Event) => (e.target as Element).closest<HTMLElement>("button")?.parentElement?.dataset.key;
const body = $("calculator");
body.addEventListener("pointerdown", (e) => {
  const id = idOf(e);
  if (!id || e.button !== 0) return;
  navigator.vibrate?.(8);
  press(id);
});
// Screen readers and the keyboard click without a pointer.
body.addEventListener("click", (e) => { const id = idOf(e); if (id && e.detail === 0) press(id); });
body.addEventListener("contextmenu", (e) => e.preventDefault());

const TYPED: Record<string, string> = {
  "*": "mul", x: "mul", "/": "div", "+": "add", "-": "sub", ".": "dot", ",": "shift close", "(": "open", ")": "close", "^": "pow", "=": "eq", Enter: "eq",
  Backspace: "del", Delete: "del", Escape: "ac", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
  e: "exp", s: "sin", c: "cos", t: "tan", l: "ln", g: "log", r: "sqrt", h: "hyp", a: "ans", f: "frac", m: "mplus",
  "!": "shift inv", "%": "shift open", p: "shift exp", "|": "abs", b: "logb", d: "sd",
};
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onButton = (e.target as Element).closest?.("button") && e.key === "Enter" && (e.target as Element).matches(":focus-visible");
  const ids = /^\d$/.test(e.key) ? e.key : TYPED[e.key];
  if (!ids || onButton) return;
  e.preventDefault();
  for (const id of ids.split(" ")) {
    press(id);
    const el = document.querySelector(`[data-key="${id}"] button`);
    el?.classList.add("down");
    setTimeout(() => el?.classList.remove("down"), 110);
  }
});

setInterval(() => { if (calculator.view().cursor && !document.hidden) { blink = !blink; draw(); } }, 530);
draw();
if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js").catch(() => {});
