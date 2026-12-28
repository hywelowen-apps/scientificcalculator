/** Compares the screen with answers worked out separately at 60 digits. See generate.py. EXPECTED can name another file of cases. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { press, read } from "./keys.ts";

const groups = new Map<string, [string, string][]>();
for (const line of readFileSync(process.env.EXPECTED ?? new URL("./expected.tsv", import.meta.url), "utf8").trim().split("\n")) {
  const [group, keys, want] = line.split("\t") as [string, string, string];
  groups.set(group, [...(groups.get(group) ?? []), [keys, want]]);
}
for (const [group, cases] of groups) test(`${group} (${cases.length})`, () => {
  const wrong = cases.flatMap(([keys, want]) => { const got = read(press(keys)); return got === want ? [] : [`${keys}\n    shows ${got}\n    not   ${want}`]; });
  assert.equal(wrong.length, 0, `${wrong.length} of ${cases.length} are wrong:\n${wrong.slice(0, 12).join("\n")}`);
});
