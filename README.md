# Scientific calculator

A scientific calculator web app. You key in an expression in the order you would write it, and it is drawn that way too, with stacked fractions, roots and raised powers. It runs entirely in the browser, works offline and can be installed on a phone. It is live at https://scicalculator.hywelowen.org, on Cloudflare Workers, as static files with no server code.

- `web/engine.ts`: parses and works out expressions. `web/format.ts`: how results are shown.
- `web/calculator.ts`: the key layout and what each key does. It doesn't touch the page, so the tests press keys directly.
- `web/layout.ts`: places the characters and lines for the keys typed so far, with fractions stacked and powers raised.
- `web/main.ts`, `web/style.css`: the page.
- `public/sw.js`: offline copy.

## Commands

`npm run dev`, `npm run check`, `npm test`, `npm run preview` (the built version, with offline support). `npm run deploy` builds and publishes it.

For a minute or so after the first deployment, some files gave error 1104 while it spread. If that happens again, wait and reload.

## Tests

`npm test` runs three sets:

- `test/calculator.test.ts`: examples of each feature, written by hand.
- `test/expected.test.ts`: about 5,000 calculations in `test/expected.tsv`, from single functions to long expressions and physics formulas. `test/generate.py` works out what the screen should show, separately from the calculator, at 60 digits. After changing the order of operations, the constants or how answers are shown, change it to match and run it again. It needs Python with `mpmath`.
- `test/random.test.ts`: random key presses, to check that nothing breaks.

To look for faults with new cases: `python3 test/generate.py --seed 7 --scale 5 --out /tmp/more.tsv && EXPECTED=/tmp/more.tsv npm test`. For more random keys: `RUNS=50000 SEED=7 npm test`.

## Order of operations

1. Functions typed after a value: x², x³, x⁻¹, x!, ° ′ ″
2. Powers and roots: xʸ, ˣ√
3. Fractions
4. Multiplication with no sign before π, e, Ans or a constant: `2π`
5. Functions typed before a value, and (−): √, log, sin, Abs
6. Multiplication with no sign before a function or bracket: `2√3`, `2(1+2)`
7. × ÷
8. + −

Functions typed before a value are worked out from right to left, and everything else from left to right. So `1÷2π` is 1÷(2π), `(−)2²` is −4, `6÷2(1+2)` is 1 and `2^3^2` is 64. The screen shows what a root, power or fraction applies to.

Tap the expression to put the cursor there. The fraction key can be pressed before or after the top number, and SHIFT `a b/c` starts a mixed fraction. The arrows, or another press of the fraction key, move to the next part.

A fraction to a whole power stays a fraction. A negative number can have a fraction as its power if the bottom of the fraction is odd, so (−8)^(2/3) is 4 and (−8)^(1/2) is an error.

`%` works out the calculation at once: `1500×12%` is 180, and pressing + or − next adds or takes off that percentage. Brackets still open at the end can be left out.

## Settings

The top of the screen shows the angle unit (Deg or Rad), the units of the constants (Sci for SI, or MeV) and the number format (Norm 1 or 2, Fix with its decimal places, or Sig with its significant digits). Tap one to change it, or use MODE.

## Colours

MODE 4 chooses a scheme: automatic (light or dark, as the device is), dark, light, black, ocean or sepia. They are at the top of `web/style.css`.

## Constants

SHIFT and a number or operator key gives a physical constant in SI units, from [CODATA 2022](https://physics.nist.gov/constants): c, h, ħ, qₑ (the elementary charge, so that e can be Euler's number), k_B, N_A, G, ε₀, μ₀, mₑ, mₚ, mₙ and u.

MODE 3 switches these keys to nuclear units, MeV and fm. Masses are rest energies, so mₑ is 0.511 and needs no c².

| Key | SI | Nuclear | | Key | SI | Nuclear |
|---|---|---|---|---|---|---|
| 7 | c | ħc | | 1 | G | m_d, deuteron mass |
| 8 | h | h | | 2 | ε₀ | m_α, alpha particle mass |
| 9 | ħ | ħ | | 3 | μ₀ | μ_N, nuclear magneton |
| 4 | qₑ | α, fine-structure constant | | × ÷ + | mₑ mₚ mₙ | mₑ mₚ mₙ |
| 5 6 | k_B N_A | k_B N_A | | − | u | u |

Results can go from 1e-300 to 1e300, because steps in formulas such as k⁴/h³ are very small.

Not included: memories (Ans holds the last answer), solving, integration, statistics, tables, equations, complex numbers, number bases, matrices and vectors.

## Computer keyboard

Digits and operators work as expected. Also: Enter `=`, Esc AC, Backspace DEL, arrows, `s` `c` `t` sin cos tan, `l` ln, `g` log, `r` √, `h` hyp, `f` fraction, `d` S⇔D, `e` ×10ˣ, `p` π, `a` Ans, `|` Abs, `!`, `%`.

## Licence

[MIT](LICENSE)
