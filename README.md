# Scientific calculator

A scientific calculator web app. You key in an expression in the order you would write it, and it is drawn that way too, with stacked fractions, roots and raised powers. It runs entirely in the browser, works offline and can be installed on a phone. It is live at https://calculator.hywelowen.org, on Cloudflare Workers, as static files with no server code.

- `web/engine.ts`: parses and works out expressions. `web/format.ts`: how results are shown.
- `web/calculator.ts`: the key layout and what each key does. It doesn't touch the page, so the tests press keys directly.
- `web/layout.ts`: places the characters and lines for the keys typed so far, with fractions stacked and powers raised.
- `web/main.ts`, `web/style.css`: the page.
- `public/sw.js`: offline copy.

## Commands

`npm run dev`, `npm run check`, `npm test`, `npm run preview` (the built version, with offline support). `npm run deploy` builds and publishes it.

For a minute or so after the first deployment, some files gave error 1104 while it spread. If that happens again, wait and reload.

## Order of operations

1. Functions typed after a value: x², x³, x⁻¹, x!, ° ′ ″
2. Powers and roots: xʸ, ˣ√
3. Fractions
4. Multiplication with no sign before π, e or Ans: `2π`
5. Functions typed before a value, and (−): √, log, sin, Abs
6. Multiplication with no sign before a function or bracket: `2√3`, `2(1+2)`
7. nPr, nCr
8. × ÷
9. + −

Functions typed before a value are worked out from right to left, and everything else from left to right. So `1÷2π` is 1÷(2π), `(−)2²` is −4, `6÷2(1+2)` is 1 and `2^3^2` is 64. The screen shows what a root, power or fraction applies to.

`%` works out the calculation at once: `1500×12%` is 180, and pressing + or − next adds or takes off that percentage. Brackets still open at the end can be left out.

Not included: memories (Ans holds the last answer), solving, integration, statistics, tables, equations, complex numbers, number bases, matrices and vectors.

## Computer keyboard

Digits and operators work as expected. Also: Enter `=`, Esc AC, Backspace DEL, arrows, `s` `c` `t` sin cos tan, `l` ln, `g` log, `r` √, `h` hyp, `f` fraction, `d` S⇔D, `e` ×10ˣ, `p` π, `a` Ans, `|` Abs, `!`, `%`.

## Licence

[MIT](LICENSE)
