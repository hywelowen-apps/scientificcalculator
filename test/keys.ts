import { Calculator } from "../web/calculator.ts";

/** Presses keys by id, separated by spaces. Runs of digits can be written together, and "s:" is SHIFT. */
export function press(keys: string, c = new Calculator()): Calculator {
  for (const word of keys.split(" ")) {
    const [, held, id] = /^(s:)?(.+)$/.exec(word)!;
    if (held) c.press("shift");
    if (/^[\d.]+$/.test(id!)) for (const d of id!) c.press(d === "." ? "dot" : d);
    else c.press(id!);
  }
  return c;
}
export function read(c: Calculator): string {
  const v = c.view();
  return v.error ? `${v.error} ERROR` : v.result ? v.result.main + (v.result.exp ? `e${v.result.exp}` : "") : "";
}
