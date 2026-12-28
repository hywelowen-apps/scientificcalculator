import assert from "node:assert/strict";
import { test } from "node:test";
import { Calculator, FUNCTION_KEYS, NUMBER_KEYS, PAD_KEYS, TOP_KEYS } from "../web/calculator.ts";
import { hasGlyph } from "../web/glyphs.ts";
import { layout } from "../web/layout.ts";

const ALL_KEYS = [...TOP_KEYS, ...PAD_KEYS, ...FUNCTION_KEYS, ...NUMBER_KEYS];

/** Presses keys by id, separated by spaces. Runs of digits can be written together, and "s:" and "a:" are SHIFT and ALPHA. */
function press(keys: string, c = new Calculator()): Calculator {
  for (const word of keys.split(" ")) {
    const [, held, id] = /^([sa]:)?(.+)$/.exec(word)!;
    if (held) c.press(held === "s:" ? "shift" : "alpha");
    if (/^[\d.]+$/.test(id!)) for (const d of id!) c.press(d === "." ? "dot" : d);
    else c.press(id!);
  }
  return c;
}
function read(c: Calculator): string {
  const v = c.view();
  return v.error ? `${v.error} ERROR` : v.result ? v.result.main + (v.result.exp ? `e${v.result.exp}` : "") : "";
}
const RAD = "mode 2 ";
const cases = (list: [string, string][]) => { for (const [keys, want] of list) assert.equal(read(press(keys)), want, keys); };

test("arithmetic", () => cases([
  ["3 mul 5 exp neg 9 eq", "1.5e-8"],
  ["5 mul open 9 add 7 eq", "80"],
  ["123 add 30 sq eq", "1023"],
  ["12 cu eq", "1728"],
  ["open 3 inv sub 4 inv close inv eq", "12"],
  ["8 s:inv eq", "40320"],
  ["2 pow 4 eq", "16"],
]));

test("functions", () => cases([
  ["sin 63 dms 52 dms 41 dms eq", "0.897859012"],
  [RAD + "cos open s:exp div 3 eq", "0.5"],
  [RAD + "s:cos open sqrt 2 div 2 eq", "0.785398163"],
  ["s:tan 0.741 eq", "36.53844577"],
  ["hyp sin 3.6 eq", "18.28545536"],
  ["hyp s:sin 30 eq", "4.094622224"],
  ["log 1.23 eq", "0.089905111"],
  ["ln 90 eq", "4.49980967"],
  ["ln a:exp eq", "1"],
  ["s:ln 10 eq", "22026.46579"],
  ["s:log 1.5 eq", "31.6227766"],
  ["sqrt 2 add sqrt 3 mul sqrt 5 eq", "5.287196909"],
  ["s:sqrt 5 add s:sqrt open neg 27 close eq", "-1.290024053"],
  ["7 s:pow 123 eq", "1.988647795"],
  ["3 s:exp eq", "9.424777961"],
  ["7 s:mul 4 eq", "840"],
  ["10 s:div 4 eq", "210"],
  ["4.25 s:ans 2 eq", "243.5070629"],
]));

test("order of operations", () => cases([
  ["s:ln ln sqrt 120 eq", "10.95445115"],
  ["open neg 2 close pow 4 eq", "16"],
  ["neg 2 pow 4 eq", "-16"],
  ["1 div 2 s:exp eq", "0.159154943"],
  ["6 div 2 open 1 add 2 eq", "1"],
  ["6 div 2 mul open 1 add 2 eq", "9"],
  ["6 div 2 sqrt 9 eq", "1"],
  ["sin 30 mul 2 eq", "1"],
  ["2 pow neg 3 eq", "0.125"],
  ["2 pow 3 pow 2 eq", "64"],
  ["1 frac 2 s:exp eq", "1.570796327"],
]));

test("fractions", () => {
  cases([
    ["2 frac 3 add 1 frac 5 eq", "13⌟15"],
    ["3 frac 1 frac 4 add 1 frac 2 frac 3 eq", "4⌟11⌟12"],
    ["2 frac 4 eq", "1⌟2"],
    ["1 frac 2 add 1.6 eq", "2.1"],
    ["2.75 eq frac", "2⌟3⌟4"],
    ["2.75 eq frac s:sd", "11⌟4"],
    ["1 frac 2 eq frac", "0.5"],
    ["1 frac 2 eq frac frac", "1⌟2"],
    ["1 frac 2 frac 3 eq s:sd", "5⌟3"],
    ["1 frac 2 frac 3 eq s:sd s:sd", "1⌟2⌟3"],
    ["1 div 3 eq", "0.333333333"],
    ["neg 5 frac 3 eq", "-1⌟2⌟3"],
    ["1 frac 0 eq", "Math ERROR"],
  ]);
});

test("percentages", () => {
  cases([
    ["1500 mul 12 s:open", "180"],
    ["660 div 880 s:open", "75"],
    ["2500 mul 15 s:open add", "2875"],
    ["3500 mul 25 s:open sub", "2625"],
    ["168 add 98 add 734 eq s:rcl neg a:neg mul 20 s:open sub", "800"],
    ["300 add 500 s:open", "160"],
    ["46 sub 40 s:open", "15"],
    ["46 sub 40 s:open left left left left left left 8 eq", "20"],
  ]);
});

test("degrees, minutes and seconds", () => cases([
  ["2.258 eq dms", "2°15°28.8"],
  ["2.258 eq dms dms", "2.258"],
  ["12 dms 34 dms 56 dms mul 3.45 eq", "43°24°31.2"],
  ["1.9999999 eq dms", "2°0°0"],
  ["12 dms 34 eq", "Syntax ERROR"],
]));

test("Fix, Sci, Norm, Rnd and ENG", () => {
  const fix3 = "mode mode 1 3 ";
  cases([
    [fix3 + "200 div 7 mul 14 eq", "400.000"],
    [fix3 + "200 div 7 eq mul 14 eq", "400.000"],
    [fix3 + "200 div 7 eq s:0 mul 14 eq", "399.994"],
    ["mode mode 2 2 1 div 3 eq", "3.3e-1"],
    ["mode mode 1 2 1.005 eq", "1.01"],
    ["1 div 200 eq", "5e-3"],
    ["mode mode 3 2 1 div 200 eq", "0.005"],
    ["9999999999 add 1 eq", "1e10"],
    ["9999999999 eq", "9999999999"],
    ["6.02 exp 23 mul 123456789 eq", "7.432098698e31"],
    ["1 exp 99 eq", "1e99"], ["1 exp neg 99 eq", "1e-99"], ["1 exp 50 eq eng", "100e48"],
    ["1.5 exp neg 20 eq", "1.5e-20"], [fix3 + "1 exp 30 eq", "1e30"], ["mode mode 2 4 9.9999 exp 40 eq", "1.000e41"],
    ["56088 eq eng", "56.088e3"],
    ["0.08125 eq eng", "81.25e-3"],
    ["1234 eq eng eng", "1234e0"],
    ["1234 eq s:eng", "0.001234e6"],
  ]);
});

test("memory and Ans", () => {
  const c = press("23 add 9 s:rcl mplus 53 sub 6 mplus 45 mul 2 s:mplus rcl mplus");
  assert.equal(read(c), "-11");
  assert.ok(c.view().on.includes("M"));
  cases([
    ["193.2 s:rcl neg div 23 eq", "8.4"],
    ["193.2 s:rcl neg a:neg div 28 eq", "6.9"],
    ["3 eq sq eq", "9"],
    ["3 eq add 4 eq", "7"],
    ["3 eq sqrt 4 eq", "2"],
    ["5 s:rcl cos 2 a:cos eq", "10"],
  ]);
});

test("coordinates go to E and F", () => {
  const c = press("s:sub 2 s:close 60 eq");
  assert.equal(read(c), "1");
  assert.equal(read(press("rcl tan", c)), "1.732050808");
  assert.equal(read(press(RAD + "s:add 1 s:close sqrt 3 eq rcl tan")), "1.047197551");
});

test("no binary rounding noise", () => cases([
  ["0.1 add 0.2 sub 0.3 eq", "0"],
  ["100.1 sub 100 sub 0.1 eq", "0"],
  ["sin 180 eq", "0"],
  ["cos 90 eq", "0"],
  ["tan 45 eq", "1"],
  [RAD + "sin s:exp eq", "0"],
  [RAD + "tan open s:exp div 2 eq", "Math ERROR"],
  ["open sqrt 2 close sq sub 2 eq", "0"],
]));

test("errors put the cursor where the problem is", () => {
  const c = press("14 div 0 mul 2 eq");
  assert.equal(read(c), "Math ERROR");
  press("5", c);
  assert.equal(read(c), "Math ERROR");
  assert.equal(press("left", c).view().cursor!.at, 2);
  assert.equal(read(press("right 7 eq", c)), "4");
  cases([
    ["2 add mul 3 eq", "Syntax ERROR"], ["2 add eq", "Syntax ERROR"], ["close eq", "Syntax ERROR"], ["1.2.3 eq", "Syntax ERROR"],
    ["sqrt neg 1 eq", "Math ERROR"], ["70 s:inv eq", "Math ERROR"], ["tan 90 eq", "Math ERROR"], ["ln 0 eq", "Math ERROR"],
    ["0 pow 0 eq", "Math ERROR"], ["2 pow 999 eq", "Math ERROR"], ["2 sub 3 s:div 5 eq", "Math ERROR"],
    [`${"open ".repeat(30)}1 eq`, "Stack ERROR"],
  ]);
  assert.equal(read(press("ac", press("1 div 0 eq"))), "0");
});

test("editing and replay", () => {
  cases([
    ["123 left left 9 eq", "193"],
    ["123 left left s:del 9 eq", "1923"],
    ["123 left left del eq", "13"],
    ["123 del eq", "12"],
    ["1 add 1 eq 2 add 2 eq ac up up", "2"],
    ["1 add 1 eq 2 add 2 eq up", "2"],
    ["1 add 1 eq 2 add 2 eq up down", "4"],
    ["1 add 1 eq 2 add 2 eq up mul 10 eq", "20"],
  ]);
  const c = press("1 ".repeat(100).trim());
  assert.equal(c.view().line.length, 79);
});

test("saves and restores", () => {
  const a = press("mode 2 5 s:rcl neg"), b = new Calculator();
  b.load(a.save());
  assert.deepEqual([b.unit, b.vars.A.v, read(press("up", b))], ["Rad", 5, "5"]);
  for (const bad of [null, "", "{}", '{"unit":"Deg"}', "null"]) { const c = new Calculator(); c.load(bad); assert.equal(c.unit, "Deg"); }
});

test("clearing", () => {
  const c = press("5 s:rcl neg s:9 1 eq");
  assert.equal(c.vars.A.v, 0);
  assert.equal(press("mode 2 s:9 3 ac").unit, "Rad");
  assert.equal(press("mode 2 s:9 3 eq").unit, "Deg");
});

test("every character the display can show has a glyph", () => {
  for (const key of ALL_KEYS) for (const held of ["", "shift", "alpha"]) for (const hyp of ["", "hyp"]) {
    const c = new Calculator();
    for (const id of [hyp, held, key.id]) if (id) c.press(id);
    const { line, menu = "" } = c.view();
    for (const ch of line.join("") + menu) assert.ok(hasGlyph(ch), `${held} ${key.id}: ${ch}`);
  }
  for (const ch of "Math Syntax Stack ERROR Fix Sci Norm 0~9? 1~2? Mcl Mode All Mem clear = Reset all→[AC]:Cancel [◀][▶]:Goto") assert.ok(hasGlyph(ch), ch);
});

test("absolute values and logs to a base", () => cases([
  ["abs open 3 sub 8 eq", "5"],
  ["abs neg 1 frac 2 eq", "1⌟2"],
  ["logb 2 s:close 8 eq", "3"],
  ["2 logb 3 s:close 81 close add 1 eq", "9"],
  ["logb 1 s:close 8 eq", "Math ERROR"],
  ["logb 2 eq", "Syntax ERROR"],
]));

test("S⇔D switches between fraction and decimal", () => cases([
  ["1 frac 4 eq sd", "0.25"], ["1 frac 4 eq sd sd", "1⌟4"], ["0.75 eq sd", "3⌟4"],
]));

test("written layout", () => {
  const size = (keys: string) => { const { w, up, down } = layout(press(keys).view().tokens); return [w, up, down]; };
  assert.deepEqual(size("123"), [18, 3, 3]);
  assert.deepEqual(size("1 frac 2"), [8, 8, 8]);
  assert.deepEqual(size("1 frac 2 frac 3"), [14, 8, 8]);
  assert.deepEqual(size("sqrt 2"), [12, 5, 3]);
  assert.deepEqual(size("2 pow 3"), [12, 7, 3]);
  // Only what the root applies to goes under the bar.
  assert.ok(size("sqrt 2 add 3")[0]! > size("sqrt 23")[0]!);
});

test("any input can be drawn, with a place for the cursor at every key", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const ids = [...FUNCTION_KEYS, ...NUMBER_KEYS, ...TOP_KEYS].map((key) => key.id).filter((id) => !["eq", "ac", "on", "mode", "ans", "mplus", "rcl", "del", "shift", "alpha", "9", "open"].includes(id));
  for (let n = 0; n < 4000; n++) {
    const c = new Calculator();
    for (let i = random(14); i >= 0; i--) {
      if (random(4) === 0) c.press("shift");
      c.press(random(8) === 0 ? "open" : ids[random(ids.length)]!);
    }
    const { tokens } = c.view(), drawn = layout(tokens);
    assert.ok(Number.isFinite(drawn.w + drawn.up + drawn.down));
    for (let i = 0; i <= tokens.length; i++) assert.ok(drawn.marks.has(i), `${tokens.join(" ")} at ${i}`);
    c.press("eq");
  }
});
