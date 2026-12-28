/** Presses keys at random, to check that nothing breaks however an expression is mistyped. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Calculator, FUNCTION_KEYS, NUMBER_KEYS } from "../web/calculator.ts";
import { layout, layoutResult } from "../web/layout.ts";

const RUNS = Number(process.env.RUNS ?? 4000);
/** The same numbers every time, so that a failure can be repeated. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const next = random(Number(process.env.SEED ?? 1));
const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
const KEYS = [...FUNCTION_KEYS, ...NUMBER_KEYS].map((key) => key.id);
const LIKELY = [..."1234567890", ..."123", "dot", "add", "sub", "mul", "div", "open", "close", "frac", "sq", "sqrt", "pow", "neg", "shift", "shift", "eq", "eq"];
const NUMBER = String.raw`-?\d{1,10}(\.\d{1,9})?`;
const SHOWN = new RegExp(`^(${NUMBER}|-?\\d+(⌟\\d+){1,2}|-?\\d+°\\d{1,2}′\\d{1,2}(\\.\\d+)?″)$`);

function check(c: Calculator, keys: string[]): void {
  const said = keys.join(" "), view = c.view(), { marks, w, up, down, items } = layout(view.tokens);
  for (let i = 0; i <= view.tokens.length; i++) assert.ok(marks.has(i), `no place for the cursor at ${i}: ${said}`);
  assert.ok([w, up, down, ...items.flatMap((i) => [i.x, i.y, i.s])].every(Number.isFinite), `drawn wrongly: ${said}`);
  if (view.cursor) assert.ok(view.cursor.at >= 0 && view.cursor.at <= view.tokens.length, `cursor outside: ${said}`);
  if (view.error) assert.ok(view.errorAt! >= 0 && view.errorAt! <= view.tokens.length, `error outside: ${said}`);
  if (view.result) {
    assert.match(view.result.main, SHOWN, said);
    assert.doesNotMatch(view.result.main, /^-0(\.0*)?$/, said);
    if (view.result.exp !== undefined) assert.match(view.result.exp, /^-?\d{1,3}$/, said);
    layoutResult(view.result);
  }
}

test(`${RUNS} runs of random keys`, () => {
  for (let run = 0; run < RUNS; run++) {
    const c = new Calculator(), keys: string[] = [], from = run % 2 ? KEYS : LIKELY;
    for (let i = 0; i < 40; i++) {
      if (next() < 0.05) c.point(Math.floor(next() * 90) - 5);
      keys.push(pick(from));
      try { c.press(keys.at(-1)!); check(c, keys); } catch (e) { throw e instanceof assert.AssertionError ? e : new Error(keys.join(" "), { cause: e }); }
    }
    const again = new Calculator();
    again.load(c.save());
    assert.equal(again.save(), c.save(), keys.join(" "));
  }
});

test("replaying a calculation gives the same answer", () => {
  for (let run = 0; run < RUNS / 4; run++) {
    const c = new Calculator(), keys = Array.from({ length: 12 }, () => pick(LIKELY.slice(0, -4)));
    for (const key of [...keys, "eq"]) c.press(key);
    const first = c.view();
    if (!first.result || first.cursor || c.history.length !== 1 || first.tokens.includes("Ans")) continue;
    for (const key of ["ac", "up"]) c.press(key);
    assert.deepEqual(c.view().result, first.result, keys.join(" "));
    c.press("eq");
    assert.deepEqual(c.view().result, first.result, keys.join(" "));
  }
});
