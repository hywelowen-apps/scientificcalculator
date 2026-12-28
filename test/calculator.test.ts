import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Calculator, FUNCTION_KEYS, NUMBER_KEYS, SCHEMES } from "../web/calculator.ts";
import { layout } from "../web/layout.ts";
import { press, read } from "./keys.ts";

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
  ["ln s:dot eq", "1"],
  ["s:ln 10 eq", "22026.46579"],
  ["s:log 1.5 eq", "31.6227766"],
  ["sqrt 2 add sqrt 3 mul sqrt 5 eq", "5.287196909"],
  ["s:cu 5 add s:cu open neg 27 close eq", "-1.290024053"],
  ["7 s:pow 123 eq", "1.988647795"],
  ["3 s:exp eq", "9.424777961"],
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

test("powers of negative numbers and of fractions", () => cases([
  ["open neg 8 close pow frac 1 right 3 eq", "-2"], ["open neg 8 close pow frac 2 right 3 eq", "4"], ["open neg 32 close pow 0.4 eq", "4"], ["open neg 8 close pow open 2 div 3 eq", "4"],
  ["open neg 8 close pow neg open 2 frac 3 eq", "0.25"], ["open neg 8 close pow open 5 frac 3 eq", "-32"], ["1.5 s:pow neg 8 eq", "4"],
  ["open neg 8 close pow frac 1 right 2 eq", "Math ERROR"], ["open neg 8 close pow frac 3 right 4 eq", "Math ERROR"], ["open neg 8 close pow s:exp eq", "Math ERROR"], ["open neg 8 close pow sqrt 2 eq", "Math ERROR"],
  ["open 1 frac 3 close pow 2 eq", "1⌟9"], ["open 2 frac 3 close pow neg 2 eq", "2⌟1⌟4"], ["open neg 2 frac 3 close pow 3 eq", "-8⌟27"], ["open 1 frac 3 close pow 0 eq", "1"],
  ["open 1 frac 3 close pow 30 eq", "4.85693575e-15"], ["2 pow neg 3 eq", "0.125"],
]));

test("fractions", () => {
  cases([
    ["2 frac 3 add 1 frac 5 eq", "13⌟15"],
    ["3 frac 1 frac 4 add 1 frac 2 frac 3 eq", "4⌟11⌟12"],
    ["2 frac 4 eq", "1⌟2"],
    ["1 frac 2 add 1.6 eq", "2.1"],
    ["2.75 eq sd", "2⌟3⌟4"],
    ["2.75 eq sd s:sd", "11⌟4"],
    ["1 frac 2 eq sd", "0.5"],
    ["1 frac 2 eq sd sd", "1⌟2"],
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
    ["300 add 500 s:open", "160"],
    ["46 sub 40 s:open", "15"],
    ["46 sub 40 s:open left left left left left del 8 eq", "20"],
  ]);
});

test("degrees, minutes and seconds", () => cases([
  ["2.258 eq dms", "2°15′28.8″"],
  ["2.258 eq dms dms", "2.258"],
  ["12 dms 34 dms 56 dms mul 3.45 eq", "43°24′31.2″"],
  ["1.9999999 eq dms", "2°0′0″"],
  ["12 dms 34 eq", "Syntax ERROR"],
]));

test("Fix, Sci, Norm, Rnd and ENG", () => {
  const fix3 = "mode mode 1 3 ";
  cases([
    [fix3 + "200 div 7 mul 14 eq", "400.000"],
    [fix3 + "200 div 7 eq mul 14 eq", "400.000"],
    ["mode mode 2 2 1 div 3 eq", "3.3e-1"],
    ["mode mode 1 2 1.005 eq", "1.01"],
    ["1 div 200 eq", "5e-3"],
    ["mode mode 3 2 1 div 200 eq", "0.005"],
    ["9999999999 add 1 eq", "1e10"],
    ["9999999999 eq", "9999999999"],
    ["6.02 exp 23 mul 123456789 eq", "7.432098698e31"],
    ["1 exp 99 eq", "1e99"], ["1 exp 299 eq", "1e299"], ["1 exp 300 eq", "Math ERROR"], ["1 exp neg 99 eq", "1e-99"], ["1 exp 50 eq eng", "100e48"],
    ["1.5 exp neg 20 eq", "1.5e-20"], [fix3 + "1 exp 30 eq", "1e30"], ["mode mode 2 4 9.9999 exp 40 eq", "1.000e41"],
    ["56088 eq eng", "56.088e3"],
    ["0.08125 eq eng", "81.25e-3"],
    ["1234 eq eng eng", "1234e0"],
    ["1234 eq s:eng", "0.001234e6"],
  ]);
});

test("Ans", () => cases([
  ["3 eq sq eq", "9"], ["3 eq add 4 eq", "7"], ["3 eq sqrt 4 eq", "2"], ["3 eq 2 ans eq", "6"], ["180 eq s:ans 1 eq", "180"],
]));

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
  assert.equal(read(press("right right del 7 eq", c)), "4");
  cases([
    ["2 add mul 3 eq", "Syntax ERROR"], ["2 add eq", "Syntax ERROR"], ["close eq", "Syntax ERROR"], ["1.2.3 eq", "Syntax ERROR"],
    ["sqrt neg 1 eq", "Math ERROR"], ["70 s:inv eq", "Math ERROR"], ["tan 90 eq", "Math ERROR"], ["ln 0 eq", "Math ERROR"],
    ["0 pow 0 eq", "Math ERROR"], ["2 pow 999 eq", "Math ERROR"],
    [`${"open ".repeat(30)}1 eq`, "Stack ERROR"],
  ]);
  assert.equal(read(press("ac", press("1 div 0 eq"))), "0");
});

test("editing and replay", () => {
  cases([
    ["123 left left 9 eq", "1923"],
    ["123 left left del eq", "23"],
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
  const a = press("mode 2 5 eq"), b = new Calculator();
  b.load(a.save());
  assert.deepEqual([b.unit, b.ans.v, read(press("up", b))], ["Rad", 5, "5"]);
  for (const bad of [null, "", "{}", '{"unit":"Rad"}', "null"]) { const c = new Calculator(); c.load(bad); assert.equal(c.unit, "Deg"); }
});

test("keeps every kind of calculation in the history", () => {
  const c = press("3 eq mul 4 eq 2 ans eq s:exp mul s:dot eq s:7 div 2 eq mode 3 2 s:7 sq eq 12 dms 30 dms eq sin 1 s:ans 2 eq 5 mul 10 s:open"), d = new Calculator();
  d.load(c.save());
  assert.equal(c.history.length, 9);
  assert.deepEqual(d.history, c.history);
});

test("opens what an older version saved, without the functions that have gone", () => {
  const value = { v: 5, f: [5, 1] }, c = new Calculator();
  const history = [["5", ">A"], ["vA"], ["Pol(", "1", ",", "2"], ["logb"], ["Ran"], ["2", "+", "3"]].map((tokens) => ({ tokens, value }));
  c.load(JSON.stringify({ unit: "Gra", notation: { kind: "Fix", n: 2 }, ans: value, vars: { A: value }, history }));
  assert.deepEqual([c.unit, c.notation.n, c.ans.v, c.history.map((h) => h.tokens.join(" "))], ["Deg", 2, 5, ["2 + 3"]]);
});

test("clearing", () => {
  const c = press("5 eq s:ac eq");
  assert.deepEqual([c.ans.v, c.history.length], [0, 0]);
  assert.equal(press("mode 2 s:ac ac").unit, "Rad");
  assert.equal(press("mode 2 s:ac eq").unit, "Deg");
});

test("absolute values", () => cases([
  ["abs open 3 sub 8 eq", "5"],
  ["abs neg 1 frac 2 eq", "1⌟2"],
]));

test("S⇔D switches between fraction and decimal", () => cases([
  ["1 frac 4 eq sd", "0.25"], ["1 frac 4 eq sd sd", "1⌟4"], ["0.75 eq sd", "3⌟4"],
]));

test("constants", () => {
  // Checked against the CODATA 2022 table.
  cases([
    ["s:7 eq", "299792458"], ["s:8 eq", "6.62607015e-34"], ["s:9 eq", "1.054571818e-34"], ["s:4 eq", "1.602176634e-19"], ["s:5 eq", "1.380649e-23"],
    ["s:6 eq", "6.02214076e23"], ["s:1 eq", "6.6743e-11"], ["s:2 eq", "8.854187819e-12"], ["s:3 eq", "1.256637061e-6"], ["s:mul eq", "9.109383714e-31"],
    ["s:div eq", "1.672621926e-27"], ["s:add eq", "1.674927501e-27"], ["s:sub eq", "1.660539069e-27"],
    // 1/√(ε₀μ₀) is the speed of light, mₑc² is 0.511 MeV, and the Stefan–Boltzmann constant goes below 1e-99 on the way.
    ["1 div sqrt open s:2 s:3 close eq", "299792458"], ["s:mul s:7 sq div s:4 eq", "510998.9507"],
    ["2 s:exp pow 5 s:5 pow 4 div open 15 s:8 cu s:7 sq eq", "5.670374419e-8"],
  ]);
});

test("constants in nuclear units", () => {
  const N = "mode 3 2 ";
  cases(([
    ["s:7 eq", "197.3269805"], ["s:8 eq", "4.135667697e-21"], ["s:9 eq", "6.58211957e-22"], ["s:4 eq", "7.297352564e-3"], ["s:5 eq", "8.617333262e-11"],
    ["s:6 eq", "6.02214076e23"], ["s:mul eq", "0.510998951"], ["s:div eq", "938.2720894"], ["s:1 eq", "1875.612945"], ["s:2 eq", "3727.379412"],
    ["s:3 eq", "3.152451254e-14"], ["s:add eq", "939.5654219"], ["s:sub eq", "931.4941037"],
    // The binding energy of the deuteron, e²/4πε₀, and the speed of light in fm/s.
    ["s:div add s:add sub s:1 eq", "2.22456637"], ["s:4 s:7 eq", "1.439964547"], ["s:7 div s:9 eq", "2.99792458e23"],
    // A power applies to all of ħc.
    ["s:7 sq div s:7 eq", "197.3269805"],
  ] as [string, string][]).map(([keys, want]) => [N + keys, want]));
  assert.equal(press(N + "s:7 sq").view().line.join(""), "(ħc)²");
  // An earlier calculation keeps its units after a switch, and the setting is saved.
  const c = press("s:mul eq " + N + "up eq");
  assert.equal(read(c), "9.109383714e-31");
  const d = new Calculator();
  d.load(c.save());
  assert.equal(read(press("s:mul eq", d)), "0.510998951");
  assert.equal(read(press("mode 3 1 s:mul eq", d)), "9.109383714e-31");
  assert.equal(press(N + "s:ac eq").nuclear, false);
});

test("the fraction key works before, during and after a number", () => {
  cases([
    ["frac 1 right 2 eq", "1⌟2"], ["frac 1 down 2 eq", "1⌟2"], ["frac 1 frac 2 eq", "1⌟2"], ["frac 12 down 5 up 3 eq", "24⌟3⌟5"],
    ["5 add frac 1 right 2 eq", "5⌟1⌟2"], ["sqrt frac 1 right 4 eq", "0.5"], ["2 pow frac 1 right 2 eq", "1.414213562"],
    ["7 eq frac 1 right 2 eq", "1⌟2"], ["frac 1 right 2 right add 1 eq", "1⌟1⌟2"],
    ["s:sd 1 right 2 right 3 eq", "1⌟2⌟3"], ["1 s:sd 2 right 3 eq", "1⌟2⌟3"], ["7 eq s:sd 1 right 2 right 3 eq", "1⌟2⌟3"],
    ["2.75 eq s:sd", "11⌟4"], ["frac 1 eq", "Syntax ERROR"],
  ]);
  assert.deepEqual(press("frac del").view().tokens, []);
  assert.deepEqual(press("s:sd del del").view().tokens, []);
  assert.deepEqual(press("frac 1 right del").view().tokens, ["1"]);
  assert.deepEqual(press("4 add frac del").view().tokens, ["4", "+"]);
});

test("a tap puts the cursor in place, ready to insert", () => {
  const tap = (keys: string, at: number, then: string) => { const c = press(keys); c.point(at); return press(then, c); };
  assert.equal(read(tap("123", 1, "9 eq")), "1923");
  assert.equal(read(tap("123", 2, "del eq")), "13");
  assert.equal(read(tap("12 add 5 eq", 1, "0 eq")), "107");
  assert.equal(read(tap("14 div 0 eq", 4, "7 eq")), "2");
  assert.deepEqual(tap("123", 0, "del").view().tokens, ["1", "2", "3"]);
  assert.equal(tap("12", 99, "3").view().tokens.length, 3);
});

test("written layout", () => {
  const drawn = (keys: string) => layout(press(keys).view().tokens);
  const line = drawn("123"), fraction = drawn("1 frac 2"), power = drawn("2 pow 3");
  assert.deepEqual([line.w, line.up, line.down], [18, 5, 5]);
  assert.ok(fraction.up > 10 && fraction.down > 10 && fraction.w < 12);
  assert.ok(power.up > line.up && power.down === line.down && power.w < 12);
  // Only what the root applies to goes under the bar.
  assert.ok(drawn("sqrt 2 add 3").w > drawn("sqrt 23").w);
  // The cursor stays in the bottom of a fraction, where the next digit would go.
  assert.ok(fraction.marks.get(3)!.y > 5);
});

test("menus say what is in use, and errors say where", () => {
  assert.equal(press("mode 2 mode").view().menu!.current, "2");
  assert.equal(press("mode mode 1 4 mode mode 1").view().menu!.current, "4");
  assert.deepEqual([press("14 div 0 eq").view().errorAt, press("2 add eq").view().errorAt], [2, 2]);
});

test("any input can be drawn, with a place for the cursor at every key", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const ids = [...FUNCTION_KEYS, ...NUMBER_KEYS].map((key) => key.id).filter((id) => !["eq", "ac", "mode", "ans", "del", "shift", "open"].includes(id));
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

test("colour schemes", () => {
  const c = press("mode 4");
  assert.equal(c.view().menu!.current, "2");
  assert.equal(press("3", c).scheme, "light");
  // The menu stays open until AC or MODE, and other keys do nothing.
  assert.equal(press("9", c).view().menu!.current, "3");
  assert.equal(press("ac", c).view().menu, undefined);
  const d = new Calculator();
  d.load(c.save());
  assert.equal(d.scheme, "light");
  assert.equal(press("s:ac eq", d).scheme, "light");
  d.load(d.save().replace('"light"', '"plaid"'));
  assert.equal(d.scheme, "dark");
});

test("text stands out in every colour scheme", () => {
  const css = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
  const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const PAIRS: Record<string, string> = {
    panel: "text strong dim red digit operator function name constant nuclear bracket", key: "text amber", "key-number": "strong amber", "key-move": "dim", "key-shift": "amber",
    "key-sign": "sign amber", "key-danger": "red amber", amber: "on-amber", accent: "on-accent", menu: "text dim", chosen: "text strong", page: "dim",
  };
  for (const scheme of SCHEMES.slice(1)) {
    const block = new RegExp(`\\[data-scheme=${scheme}\\] \\{([^}]*)\\}`).exec(css)![1]!, colours = Object.fromEntries([...block.matchAll(/--([\w-]+): (#\w+);/g)].map((m) => [m[1], m[2]!]));
    for (const [back, fronts] of Object.entries(PAIRS)) for (const front of fronts.split(" ")) {
      const [a, b] = [light(colours[front]!), light(colours[back]!)], contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(contrast >= 4.5, `${scheme}: ${front} on ${back} is ${contrast.toFixed(2)}`);
    }
  }
});

test("the settings at the top of the screen can be tapped", () => {
  const c = press("sin 30 eq"), said = () => Object.values(c.view().settings).join(" ");
  assert.equal(said(), "Deg Sci Norm 1");
  c.tap("unit"); c.tap("constants");
  assert.equal(said(), "Rad MeV Norm 1");
  assert.equal(read(press("ac sin open s:exp div 2 eq", c)), "1");
  c.tap("unit"); c.tap("constants");
  assert.equal(said(), "Deg Sci Norm 1");
  // The number format opens its menu, and changes the answer that is showing.
  press("ac 2 div 3 eq", c).tap("notation");
  assert.equal(c.view().menu!.current, "3");
  c.tap("unit");
  assert.equal(c.unit, "Deg", "nothing changes behind a menu");
  assert.deepEqual([read(press("1 3", c)), said()], ["0.667", "Deg Sci Fix 3"]);
  c.tap("notation"); press("2 0", c);
  assert.equal(said(), "Deg Sci Sig 10");
  c.tap("notation"); press("3 2", c);
  assert.equal(said(), "Deg Sci Norm 2");
  // They also work while something is being typed, or an error is showing.
  press("ac 1 div 0 eq", c).tap("unit");
  assert.deepEqual([read(c), c.unit], ["Math ERROR", "Rad"]);
  press("ac 12", c).tap("constants");
  assert.equal(press("3", c).view().line.join(""), "123");
});
