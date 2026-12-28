#!/usr/bin/env python3
"""Makes test/expected.tsv: key presses, and what the screen should then show.

The answers come from mpmath at 60 digits, not from the calculator. Expressions are built as trees and written
as key presses using the order of operations in the README, so the parser is tested as well as the arithmetic.
A case is left out if ordinary double precision could not settle its last displayed digit.

    python3 test/generate.py                     # rewrites test/expected.tsv
    python3 test/generate.py --seed 7 --scale 20 --out /tmp/more.tsv    # new cases, 20 times as many
"""
import argparse, random, re
from decimal import Decimal, ROUND_HALF_UP, getcontext
from fractions import Fraction
from pathlib import Path
from mpmath import mp, mpf
import mpmath as m

mp.dps = 60
getcontext().prec = 60
class MathError(Exception): pass
class Unclear(Exception): pass
U = mpf("7e-15")        # What one step may lose, including the calculator's tidying to 15 digits.
ULP = mpf("1.2e-16")

class V:
    """A value, how far off double precision could be, and its exact fraction if the calculator should have one."""
    def __init__(self, v, err=0, f=None):
        v = mpf(v.numerator) / v.denominator if isinstance(v, Fraction) else mpf(v)
        if abs(v) >= mpf("1e301"): raise MathError
        if abs(v) >= mpf("1e299") or (v != 0 and abs(v) < mpf("1e-298")): raise Unclear
        near = m.nint(v)
        if f is None and abs(v) < mpf("1e10") and (v == 0 or (near != 0 and abs(v - near) < mpf("1e-45") * abs(v))): v, f = near, Fraction(int(near))
        # So close to a whole number that the calculator would take it for one.
        if f is None and err and 0 < abs(v) < mpf("1e10") and v != near and abs(v - near) <= err + U * abs(v): raise Unclear
        if f is not None and (abs(f.numerator) >= 10**10 or f.denominator >= 10**10): f = None
        self.v, self.err, self.f = v, mpf(err), f
def digits(x):
    """Significant digits of an exact decimal, or 99."""
    x = Fraction(x)
    d = x.denominator
    for p in (2, 5):
        while d % p == 0: d //= p
    return len(Decimal(x.numerator / Decimal(x.denominator)).normalize().as_tuple().digits) if d == 1 else 99

# ---------------------------------------------------------------- arithmetic
def safe(*ns):
    if any(abs(n) > 9 * 10**15 for n in ns): raise Unclear
def exactly(a, b, op):
    """Short decimals stay exact, as 0.1 + 0.2 = 0.3."""
    if a.err or b.err or getattr(a, "q", None) is None or getattr(b, "q", None) is None: return None
    q = op(a.q, b.q)
    return q if digits(q) <= 14 else None
def result(v, err, f=None, q=None):
    out = V(v, 0 if q is not None else err, f)
    out.q = q
    return out
def add(a, b, sign=1):
    if a.f is not None and b.f is not None:
        safe(a.f.numerator * b.f.denominator, b.f.numerator * a.f.denominator, a.f.denominator * b.f.denominator)
        f = a.f + sign * b.f
        return result(f, abs(mpf(f.numerator) / f.denominator) * U, f, f if digits(f) <= 14 else None)
    q = exactly(a, b, lambda x, y: x + sign * y)
    v = a.v + sign * b.v
    if abs(v) < mpf("1e-45") * max(abs(a.v), abs(b.v)): v = mpf(0)
    return result(q if q is not None else v, a.err + b.err + U * max(abs(a.v), abs(b.v)), None, q)
def mul(a, b):
    if a.f is not None and b.f is not None:
        safe(a.f.numerator * b.f.numerator, a.f.denominator * b.f.denominator)
        f = a.f * b.f
        return result(f, abs(mpf(f.numerator) / f.denominator) * U, f, f if digits(f) <= 14 else None)
    q = exactly(a, b, lambda x, y: x * y)
    return result(q if q is not None else a.v * b.v, abs(a.v) * b.err + abs(b.v) * a.err + U * abs(a.v * b.v), None, q)
def div(a, b, always=False):
    if b.v == 0:
        if b.err: raise Unclear
        raise MathError
    if a.f is not None and b.f is not None and (always or a.f.denominator > 1 or b.f.denominator > 1):
        safe(a.f.numerator * b.f.denominator, a.f.denominator * b.f.numerator)
        f = a.f / b.f
        return result(f, abs(mpf(f.numerator) / f.denominator) * U, f, f if digits(f) <= 14 else None)
    v = a.v / b.v
    return result(v, a.err / abs(b.v) + abs(v) * b.err / abs(b.v) + U * abs(v), None, exactly(a, b, lambda x, y: x / y))
def through(fn, a, least=0):
    """Applies a function, and finds how much an error in its input matters."""
    e = max(a.err, least)
    try: v = fn(a.v)
    except MathError:
        if e:   # Only just outside what the function accepts.
            for x in (a.v - e, a.v + e):
                try: fn(x)
                except MathError: continue
                raise Unclear
        raise
    if a.err and a.v == 0: raise Unclear
    spread = 0
    if e:
        try: spread = max(abs(fn(a.v + e) - v), abs(fn(a.v - e) - v))
        except MathError: raise Unclear
    return result(v, spread + U * abs(v))
def need(ok):
    if not ok: raise MathError
def domain(fn, ok):
    def run(x):
        need(ok(x))
        return fn(x)
    return run
def trig(name, unit):
    k = m.pi / 180 if unit == "Deg" else mpf(1)
    def run(x):
        limit = mpf("4.5e10") if unit == "Deg" else mpf("785398163.4")
        need(abs(x) < limit)
        r = x * k
        if name == "tan": need(abs(m.cos(r)) > mpf("1e-40"))
        v = getattr(m, name)(r)
        return mpf(0) if abs(v) < mpf("1e-45") * abs(r) else v
    return run
INVERSE = {"asin": m.asin, "acos": m.acos, "atan": m.atan}
PLAIN = {
    "sqrt": domain(m.sqrt, lambda x: x >= 0), "cbrt": lambda x: m.sign(x) * m.cbrt(abs(x)),
    "log": domain(m.log10, lambda x: x > 0), "ln": domain(m.log, lambda x: x > 0),
    "pow10": domain(lambda x: mpf(10) ** x, lambda x: x < 5000), "exp": domain(m.exp, lambda x: x < 5000),
    "sinh": domain(m.sinh, lambda x: abs(x) < 5000), "cosh": domain(m.cosh, lambda x: abs(x) < 5000), "tanh": m.tanh,
    "asinh": m.asinh, "acosh": domain(m.acosh, lambda x: x >= 1), "atanh": domain(m.atanh, lambda x: abs(x) < 1),
}
def power(x, y, exact=None):
    """exact is the power as a fraction, if it is known. Negative numbers have real powers p/q when q is odd."""
    if x == 0: need(y > 0); return mpf(0)
    if x < 0 and y != m.nint(y):
        if exact is None:
            near = Fraction(int(m.nint(y * mpf(10)**45)), 10**45).limit_denominator(10000)
            need(abs(mpf(near.numerator) / near.denominator - y) < mpf("1e-40"))
            exact = near
        elif exact.denominator > 10000 and abs(exact.numerator) != 1: raise Unclear
        need(exact.denominator % 2)
        return (1 if exact.numerator % 2 == 0 else -1) * power(-x, y)
    if abs(y * m.log10(abs(x))) > 5000: need(y * m.log10(abs(x)) < 0); raise Unclear
    return x ** (int(y) if y == m.nint(y) else y)
def powered(a, y, exact, stays=False):
    """y is the power, and exact is the same as a fraction if it is one. A fraction to a whole power stays one."""
    if stays and a.f is not None and a.f.denominator > 1 and y.f is not None and y.f.denominator == 1 and abs(y.v) < 1000:
        f = a.f ** int(y.v)
        if max(abs(f.numerator), f.denominator) < 10**10: return result(f, abs(mpf(f.numerator) / f.denominator) * U, f, f if digits(f) <= 14 else None)
    v, spread = power(a.v, y.v, exact), 0
    if a.v < 0 and y.v != m.nint(y.v) and (y.err > ULP * 100 * abs(y.v)): raise Unclear
    if a.err and a.v == 0: raise Unclear
    if a.v and v: spread = abs(v) * (abs(y.v) * a.err / abs(a.v) + abs(m.log(abs(a.v))) * y.err)
    return result(v, spread + U * abs(v))

CONSTANTS = {  # CODATA 2022, copied from the NIST table
    "SI": dict(c="299792458", h="6.62607015e-34", qe="1.602176634e-19", kB="1.380649e-23", NA="6.02214076e23", G="6.67430e-11", eps0="8.8541878188e-12",
               mu0="1.25663706127e-6", me="9.1093837139e-31", mp="1.67262192595e-27", mn="1.67492750056e-27", u="1.66053906892e-27"),
    "MeV": dict(alpha="7.2973525643e-3", NA="6.02214076e23", md="1875.61294500", ma="3727.3794118", muN="3.15245125417e-14", me="0.51099895069",
                mp="938.27208943", mn="939.56542194", u="931.49410372"),
}
def constant(units, name):
    si = CONSTANTS["SI"]
    H, C, MEV = mpf(si["h"]), mpf(si["c"]), mpf(si["qe"]) * 10**6
    worked = {("SI", "hbar"): H / (2 * m.pi), ("MeV", "hbarc"): H / (2 * m.pi) * C / MEV * mpf(10)**15, ("MeV", "h"): H / MEV,
              ("MeV", "hbar"): H / (2 * m.pi) / MEV, ("MeV", "kB"): mpf(si["kB"]) / MEV}
    if (units, name) in worked: v = worked[units, name]; return result(v, U * v)
    q = Fraction(CONSTANTS[units][name])
    return result(q, 0, None, q)
CONSTANT_KEYS = {
    "SI": dict(c="7", h="8", hbar="9", qe="4", kB="5", NA="6", me="mul", mp="div", G="1", eps0="2", mu0="3", mn="add", u="sub"),
    "MeV": dict(hbarc="7", h="8", hbar="9", alpha="4", kB="5", NA="6", me="mul", mp="div", md="1", ma="2", muN="3", mn="add", u="sub"),
}

# ---------------------------------------------------------------- trees, and writing them as keys
KEY = dict(sin="sin", cos="cos", tan="tan", asin="s:sin", acos="s:cos", atan="s:tan", sinh="hyp sin", cosh="hyp cos", tanh="hyp tan", asinh="hyp s:sin",
           acosh="hyp s:cos", atanh="hyp s:tan", log="log", pow10="s:log", ln="ln", exp="s:ln", sqrt="sqrt", cbrt="s:cu", neg="neg", abs="abs",
           sq="sq", cu="cu", inv="inv", fact="s:inv", deg="s:ans 1", rad="s:ans 2")
PREFIX = ["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "log", "pow10", "ln", "exp", "sqrt", "cbrt", "neg", "abs"]
POSTFIX = ["sq", "cu", "inv", "fact"]
# How tightly each part binds, from loose to tight.
SUM, PRODUCT, BESIDE, FUNCTION, NAME, FRACTION, POWER, AFTER, WHOLE = range(9)

class Setting:
    def __init__(self, unit="Deg", units="SI", ans=None): self.unit, self.units, self.ans = unit, units, ans

def number(text): return ("num", text)
def value(t, s):
    k = t[0]
    if k == "num":
        q = Fraction(t[1])
        return result(q, 0, None, q)
    if k == "pi": return result(m.pi, ULP * m.pi)
    if k == "e": return result(m.e, ULP * m.e)
    if k == "ans": return s.ans
    if k == "const": return constant(s.units, t[1])
    if k == "dms":
        q = sum((Fraction(p) / 60**i for i, p in enumerate(t[1])), Fraction(0))
        return result(q, U * (mpf(q.numerator) / q.denominator), None, q if digits(q) <= 14 else None)
    if k == "(": return value(t[1], s)
    a = value(t[1], s)
    if k in ("neg", "abs"):
        if k == "abs" and a.v >= 0: return a
        return result(-a.v, a.err, None if a.f is None else -a.f, None if a.q is None else -a.q)
    if k == "sq": return mul(a, a)
    if k == "cu": return mul(mul(a, a), a)
    if k == "inv": return div(result(1, 0, None, Fraction(1)), a)
    if k == "fact":
        if a.err: raise Unclear
        need(a.v == m.nint(a.v) and 0 <= a.v <= 69)
        v = m.factorial(int(a.v))
        return result(v, U * v)
    if k in ("deg", "rad"):
        if (k == "deg") == (s.unit == "Deg"): return a
        factor = m.pi / 180 if k == "deg" else 180 / m.pi
        return result(a.v * factor, a.err * factor + U * abs(a.v * factor))
    if k in ("sin", "cos", "tan"): 
        # A decimal number of radians is not exact in binary, unless it is whole.
        whole = a.q is not None and a.q.denominator == 1
        return through(trig(k, s.unit), a, ULP * abs(a.v) if s.unit == "Rad" and not whole else 0)
    if k in INVERSE:
        scale = 180 / m.pi if s.unit == "Deg" else 1
        return through(domain(lambda x: INVERSE[k](x) * scale, lambda x: k == "atan" or abs(x) <= 1), a)
    if k in PLAIN: return through(PLAIN[k], a)
    b = value(t[2], s)
    if k == "+": return add(a, b)
    if k == "-": return add(a, b, -1)
    if k in ("*", "beside"): return mul(a, b)
    if k == "/": return div(a, b)
    if k == "frac": return div(a, b, True)
    if k == "mixed": return add(a, div(b, value(t[3], s), True), -1 if a.v < 0 else 1)
    if k == "^": return powered(a, b, b.f if b.f is not None else b.q, True)
    if k == "root":
        if a.v == 0: raise MathError
        inverse = result(1 / a.v, a.err / a.v**2 + ULP / abs(a.v))
        exact = a.f if a.f is not None else a.q
        return powered(b, inverse, None if exact is None else 1 / exact)
    raise ValueError(k)

def write(t, s, extra=0.0, rng=random):
    """Returns the keys and how tightly they bind. Adds brackets only where the README says they are needed, and sometimes spare ones."""
    k = t[0]
    def part(x, least, ok=lambda keys: True):
        keys, level = write(x, s, extra, rng)
        if level < least or not ok(keys) or rng.random() < extra: keys = ["open", *keys, "close"]
        return keys
    if k == "num":
        body, _, e = t[1].partition("e")
        return [body] + (["exp"] + (["neg"] if e[0] == "-" else []) + [e.lstrip("-")] if e else []), WHOLE
    if k == "pi": return ["s:exp"], WHOLE
    if k == "e": return ["s:dot"], WHOLE
    if k == "ans": return ["ans"], WHOLE
    if k == "const": return ["s:" + CONSTANT_KEYS[s.units][t[1]]], WHOLE
    if k == "dms": return [w for p in t[1] for w in (p, "dms")], WHOLE
    if k == "(": return ["open", *write(t[1], s, extra, rng)[0], "close"], WHOLE
    if k in POSTFIX or k in ("deg", "rad"): return part(t[1], AFTER) + KEY[k].split(), AFTER
    if k in PREFIX: return KEY[k].split() + part(t[1], FUNCTION), FUNCTION
    first = lambda keys: keys[0]
    starts_function = lambda keys: any(" ".join(keys).startswith(KEY[p] + " ") for p in PREFIX)
    def tight(x, least):
        """A function can follow xʸ or a fraction bar without brackets, but then takes in everything after it."""
        keys, level = write(x, s, extra, rng)
        if level == FUNCTION and starts_function(keys): return keys, FUNCTION
        return (keys if level >= least else ["open", *keys, "close"]), None
    if k in ("^", "root"):
        right, loose = tight(t[2], AFTER)
        return part(t[1], POWER) + ["pow" if k == "^" else "s:pow"] + right, loose or POWER
    if k in ("frac", "mixed"):
        right, loose = tight(t[-1], POWER)
        middle = part(t[2], POWER) + ["frac"] if k == "mixed" else []
        return part(t[1], POWER) + ["frac"] + middle + right, loose or FRACTION
    if k == "beside":
        right, level = write(t[2], s, extra, rng)
        named = first(right) in ("ans", "s:exp", "s:dot") or re.fullmatch(r"s:(\d|mul|div|add|sub)", first(right))
        if named and level >= FRACTION: return part(t[1], NAME) + right, NAME
        if level < FUNCTION or first(right) == "neg" or named or not (starts_function(right) or first(right) == "open"): right = ["open", *right, "close"]
        return part(t[1], BESIDE) + right, BESIDE
    if k in "*/": return part(t[1], PRODUCT) + [{"*": "mul", "/": "div"}[k]] + part(t[2], BESIDE), PRODUCT
    return part(t[1], SUM) + [{"+": "add", "-": "sub"}[k]] + part(t[2], PRODUCT), SUM

def steps(keys):
    return sum(len(w) if re.fullmatch(r"[\d.]+", w) else 0 if w == "hyp" else 1 for w in keys)

# ---------------------------------------------------------------- what the screen shows
def dec(x): return Decimal(m.nstr(x, 50, strip_zeros=False))
def plain(d): 
    s = format(d, "f")
    return s.rstrip("0").rstrip(".") if "." in s else s
def places(d, n): return d.quantize(Decimal(1).scaleb(-n), rounding=ROUND_HALF_UP)
def science(d, n, keep=False):
    if d == 0: return (format(places(d, n - 1), "f") if keep else "0") + "e0"
    e = d.adjusted()
    r = places(d.scaleb(-e), n - 1)
    if abs(r) >= 10: r, e = places(r / 10, n - 1), e + 1
    return (format(r, "f") if keep else plain(r)) + f"e{e}"
def show(d, mode=("Norm", 1)):
    kind, n = mode
    if kind == "Sci": return science(d, n or 10, True)
    whole = max(1, d.adjusted() + 1) if d else 1
    if whole > 10 or abs(places(d, 10 - whole if whole > 1 else 9)) >= 10**10: return science(d, 10)
    if kind == "Fix":
        r = places(d, min(n, 10 - whole))
        return format(abs(r) if r == 0 else r, "f")
    if d and abs(d) < Decimal("0.01" if n == 1 else "1e-9"): return science(d, 10)
    return plain(places(d, 10 - whole))
def engineering(d):
    e = d.adjusted() // 3 * 3 if d else 0
    x = d.scaleb(-e)
    return plain(places(x, 10 - max(1, x.adjusted() + 1 if x else 1))) + f"e{e}"
def as_fraction(f):
    if f is None or f.denominator == 1: return None
    n, d = abs(f.numerator), f.denominator
    s = "⌟".join(map(str, [n // d, n % d, d] if n > d else [n, d]))
    return None if len(s) > 10 else ("-" if f < 0 else "") + s
def screen(r, form=show):
    if form is show and (s := as_fraction(r.f)): return s
    if r.v == 0 and r.err: raise Unclear
    if r.err >= abs(r.v) and r.err: raise Unclear
    if r.q is not None: return form(Decimal(r.q.numerator) / Decimal(r.q.denominator))
    shown = {form(dec(r.v + k * r.err)) for k in (-1, 0, 1)}
    if len(shown) > 1: raise Unclear
    return shown.pop()

# ---------------------------------------------------------------- random parts
class Maker:
    def __init__(self, seed, scale): self.r, self.scale, self.rows, self.skipped = random.Random(seed), scale, {}, 0
    def times(self, n): return range(round(n * self.scale))
    def integer(self, most=999): return number(str(self.r.randint(1, most)))
    def decimal(self, low=-3, high=4):
        r = self.r
        n = r.randint(1, 8)
        whole = r.randint(0, max(0, min(high, n)))
        text = "".join(r.choice("0123456789") for _ in range(n)) or "1"
        if not text.strip("0"): text = "7" + text
        s = (text[:whole].lstrip("0") or "0") + ("." + text[whole:].rstrip("0") if text[whole:].rstrip("0") else "")
        return number(s if s.strip("0.") else "3.5")
    def science(self, low=-40, high=40):
        r = self.r
        return number(f"{r.choice([str(r.randint(1, 9)), f'{r.uniform(1, 9.99):.{r.randint(1, 6)}f}'])}e{r.randint(low, high)}")
    def near(self, x):
        """A number just beside a special one, where rounding matters most."""
        d = self.r.randint(1, 10)
        q = Decimal(x) + self.r.choice([-1, 1]) * Decimal(self.r.randint(1, 9)).scaleb(-d)
        return number(format(q, "f")) if q > 0 else number(str(x))
    def leaf(self, s, kinds="idse"):
        k = self.r.choice(kinds)
        if k == "i": return self.integer(self.r.choice([9, 99, 999, 99999]))
        if k == "d": return self.decimal()
        if k == "s": return self.science(-12, 12)
        if k == "n": return ("const", self.r.choice(list(CONSTANT_KEYS[s.units])))
        if k == "a" and s.ans: return ("ans",)
        return self.r.choice([("pi",), ("e",)])
    def tree(self, s, size, functions, kinds="idse"):
        """An expression with about this many operations."""
        r = self.r
        if size <= 0: return self.leaf(s, kinds)
        roll = r.random()
        if functions and roll < 0.42:
            f = r.choice(functions)
            if f == "fact": return ("fact", number(str(r.randint(0, 25))))
            return (f, self.tree(s, size - 1, functions, kinds))
        left = r.randint(0, size - 1)
        a, b = self.tree(s, left, functions, kinds), self.tree(s, size - 1 - left, functions, kinds)
        if roll < 0.52 and functions: return r.choice([("^", a, r.choice([number(str(r.randint(2, 6))), ("neg", number(str(r.randint(1, 4)))), self.decimal(high=1)])), ("root", number(str(r.randint(2, 7))), b)])
        if roll < 0.60 and functions: return ("frac", a, b)
        return (r.choice(["+", "-", "*", "/", "+", "-", "*", "/", "beside"]), a, b)

    def add(self, group, t, s=None, mode=None, eng=False, extra=0.0, before="", setup=()):
        s = s or Setting()
        try:
            keys, _ = write(t, s, extra, self.r)
            if steps(keys) > 78: return False
            try:
                r = value(t, s)
                if mode: text = screen(r, lambda d: show(d, mode)) if as_fraction(r.f) is None else as_fraction(r.f)
                elif eng: text = screen(r, engineering)
                else: text = screen(r)
            except MathError: text = "Math ERROR"
        except (Unclear, OverflowError): self.skipped += 1; return False
        while keys[-1] == "close" and self.r.random() < 0.3: keys.pop()
        front = [] if s.unit == "Deg" else ["mode 2"]
        if s.units == "MeV": front.append("mode 3 2")
        if mode: front.append({"Fix": "mode mode 1 ", "Sci": "mode mode 2 ", "Norm": "mode mode 3 "}[mode[0]] + str(mode[1]))
        self.rows[" ".join([*front, *setup, *keys, "eq", *(["eng"] if eng and text != "Math ERROR" else [])])] = (group, text)
        return True

    # ------------------------------------------------------------ groups of cases
    def everything(self):
        r = self.r
        deg, rad, mev = Setting(), Setting("Rad"), Setting("Deg", "MeV")
        # Every function over its whole range, and right beside its special points.
        special = {"sin": [30, 45, 60, 90, 180, 270, 360, 720], "cos": [30, 45, 60, 90, 180, 270, 360], "tan": [45, 60, 89, 90, 135, 180, 270], "asin": ["0.5", 1], "acos": ["0.5", 1],
                   "atan": [1], "ln": [1], "log": [1, 10, 1000], "acosh": [1], "atanh": [1], "sqrt": [1, 4], "cbrt": [8], "exp": [1], "pow10": [1, 2]}
        ranges = {"asin": (-10, 0), "acos": (-10, 0), "atanh": (-10, 0), "exp": (-9, 2), "sinh": (-9, 2), "cosh": (-9, 2), "tanh": (-9, 1), "pow10": (-9, 2), "sin": (-9, 9), "cos": (-9, 9), "tan": (-9, 9)}
        for f in PREFIX:
            low, high = ranges.get(f, (-200, 200))
            settings = [deg, rad] if f in ("sin", "cos", "tan", "asin", "acos", "atan") else [deg]
            for s in settings:
                for _ in self.times(30):
                    e = r.randint(low, high)
                    x = number(f"{r.uniform(1, 9.99):.{r.randint(0, 7)}f}e{e}") if abs(e) > 7 or r.random() < 0.2 else number(format(Decimal(f"{r.uniform(1, 9.99):.{r.randint(0, 5)}f}").scaleb(e), "f"))
                    self.add("function " + f, (f, ("neg", x) if r.random() < 0.3 else x), s)
                for x in special.get(f, []) if s is deg else []:
                    self.add("function " + f, (f, number(str(x))), s)
                    self.add("function " + f, (f, ("neg", number(str(x)))), s)
                    for _ in self.times(3): self.add("beside a special value", (f, self.near(x)), s)
            if f in ("sin", "cos", "tan"):
                for n in range(1, 13):
                    for d in (2, 3, 4, 6): self.add("multiples of pi", (f, ("frac", ("beside", number(str(n)), ("pi",)), number(str(d)))), rad)
        for _ in self.times(60):
            f = r.choice(["sin", "cos", "tan"])
            self.add("large angles", (f, number(str(r.randint(1000, 10**r.randint(4, 8) * 7)))), rad)
            self.add("large angles", (f, number(f"{r.uniform(1000, 10**r.randint(4, 10) * 4):.{r.randint(0, 4)}f}")), deg)
        for n in range(0, 72): self.add("factorial", ("fact", number(str(n))))
        self.add("factorial", ("fact", number("2.5"))); self.add("factorial", ("fact", ("neg", number("3"))))
        for f in ("sq", "cu", "inv"):
            for _ in self.times(30): self.add("function " + f, (f, r.choice([self.integer(99999), self.decimal(), self.science(-90, 90), ("neg", self.decimal())])))
        for _ in self.times(150): self.add("powers", ("^", r.choice([self.integer(99), self.decimal(), self.science(-9, 9), ("neg", self.integer(20)), self.near(1)]), r.choice([self.integer(30), self.decimal(), ("neg", self.decimal()), ("frac", self.integer(9), self.integer(9)), self.integer(99999)])))
        for _ in self.times(80):
            x = ("neg", r.choice([self.integer(99), self.decimal(), ("frac", self.integer(9), self.integer(9))]))
            y = r.choice([("frac", self.integer(20), self.integer(20)), number(f"0.{r.randint(1, 99)}"), ("neg", ("frac", self.integer(9), self.integer(9))), ("/", self.integer(9), self.integer(9))])
            self.add("powers of negative numbers", ("^", x, y) if r.random() < 0.7 else ("root", y, x))
        for _ in self.times(80): self.add("powers of fractions", ("^", ("frac", r.choice([self.integer(12), ("neg", self.integer(9))]), self.integer(12)), r.choice([number(str(r.randint(0, 12))), ("neg", number(str(r.randint(1, 9))))])))
        for _ in self.times(80): self.add("roots", ("root", r.choice([self.integer(12), self.decimal(high=1), ("neg", self.integer(5))]), r.choice([self.integer(99999), self.decimal(), self.science(-90, 90), ("neg", self.integer(999))])))
        for _ in self.times(60): self.add("angles in the other unit", (r.choice(["sin", "cos", "tan"]), (r.choice(["deg", "rad"]), self.decimal())), r.choice([deg, rad]))
        for _ in self.times(60):
            d = ("dms", [str(r.randint(0, 400)), str(r.randint(0, 59)), r.choice([str(r.randint(0, 59)), f"{r.uniform(0, 59):.2f}"])])
            self.add("degrees, minutes, seconds", (r.choice(["sin", "cos", "tan"]), d))
        # Arithmetic, short to long.
        for size in range(1, 13):
            for _ in self.times(40): self.add("arithmetic", self.tree(deg, size, [], r.choice(["i", "id", "ids", "s"])), extra=r.choice([0, 0, 0.1]))
        for _ in self.times(100):   # Decimals that cancel, or nearly do.
            a, b = self.decimal(), self.decimal()
            self.add("cancelling", r.choice([("-", ("-", ("+", a, b), a), b), ("-", ("*", a, b), ("*", b, a)), ("-", ("+", a, number("0.0001")), a), ("-", ("sq", a), ("*", a, a))]))
        for _ in self.times(80): self.add("wide range", ("/" if r.random() < 0.5 else "*", self.science(-290, 290), self.science(-290, 290)))
        for _ in self.times(80): self.add("wide range", ("+" if r.random() < 0.5 else "-", self.science(-200, 200), self.science(-200, 200)))
        # Fractions.
        F = lambda: r.choice([("frac", self.integer(r.choice([9, 99])), self.integer(r.choice([9, 99]))), ("mixed", self.integer(9), self.integer(9), self.integer(20)), self.integer(20)])
        for _ in self.times(300):
            t = F()
            for _ in range(r.randint(1, 4)): t = r.choice([(r.choice("+-*/"), t, F()), ("sq", t), ("neg", t), ("inv", t), ("abs", ("neg", t)), (r.choice("+-*/"), F(), t), ("frac", t, F())])
            self.add("fractions", t)
        # Long expressions using everything.
        gentle = ["sin", "cos", "tan", "atan", "tanh", "asinh", "log", "ln", "sqrt", "cbrt", "neg", "abs", "sq", "cu", "inv", "fact", "exp", "pow10", "asin", "acos", "sinh", "cosh", "acosh", "atanh"]
        for size in range(2, 21):
            for _ in self.times(75): self.add("long expressions", self.tree(s := r.choice([deg, rad]), size, gentle, r.choice(["i", "ide", "idse", "d"])), s, extra=r.choice([0, 0, 0.15]))
        for size in range(1, 11):
            for s in (deg, mev):
                for _ in self.times(25): self.add("expressions with constants", self.tree(s, size, ["sqrt", "sq", "cu", "inv", "neg", "abs", "ln", "log"], "nnide"), s)
        for _ in self.times(150):   # Using the last answer.
            before = self.r.choice([self.decimal(), self.integer(99), ("frac", self.integer(9), self.integer(9)), ("sqrt", self.integer(99))])
            try: ans = value(before, deg)
            except (MathError, Unclear): continue
            s = Setting(ans=ans)
            self.add("last answer", self.tree(s, r.randint(1, 6), gentle, "aaid"), s, setup=[*write(before, s)[0], "eq", "ac"])
        # How answers are written.
        for _ in self.times(260):
            mode = r.choice([("Fix", r.randint(0, 9)), ("Sci", r.randint(0, 9)), ("Norm", 2)])
            x = r.choice([self.decimal(), self.science(-14, 14), self.science(-250, 250), ("/", self.integer(), self.integer()), ("neg", self.decimal()), ("*", self.decimal(), number("9.999999"))])
            self.add("number formats", x, mode=mode)
        for _ in self.times(120): self.add("engineering notation", r.choice([self.integer(99999999), self.science(-250, 250), self.decimal(), ("neg", self.science(-9, 9))]), eng=True)
        self.physics(deg, rad, mev)

    def physics(self, deg, rad, mev):
        """Formulas as they would be keyed in, with random figures."""
        r = self.r
        c = lambda n: ("const", n)
        n = number
        def x(low, high, places=3): return n(f"{r.uniform(low, high):.{places}f}")
        def ten(low, high, e1, e2): return n(f"{r.uniform(low, high):.3f}e{r.randint(e1, e2)}")
        times = lambda *p: p[0] if len(p) == 1 else ("*", times(*p[:-1]), p[-1])
        by = lambda *p: p[0] if len(p) == 1 else ("beside", by(*p[:-1]), p[-1])
        SI = {
            "photon energy": lambda: ("/", by(c("h"), c("c")), ("(", ten(1, 9, -12, -6))),
            "photon energy in eV": lambda: ("frac", by(c("h"), c("c")), ("(", times(ten(1, 9, -9, -7), c("qe")))),
            "electron rest energy in eV": lambda: ("/", by(c("me"), ("sq", c("c"))), c("qe")),
            "de Broglie wavelength": lambda: ("/", c("h"), ("sqrt", ("(", by(n("2"), c("me"), ("(", times(c("qe"), x(10, 5000, 1))))))),
            "Lorentz factor": lambda: ("inv", ("(", ("sqrt", ("(", ("-", n("1"), ("sq", x(0.01, 0.999, 4))))))),
            "relativistic momentum": lambda: ("*", by(c("mp"), c("c")), ("sqrt", ("(", ("-", ("sq", x(1.01, 50)), n("1"))))),
            "cyclotron frequency": lambda: ("/", ("*", c("qe"), x(0.1, 9)), ("(", by(n("2"), ("pi",), c("mp")))),
            "Boltzmann factor": lambda: ("exp", ("(", ("/", ("neg", times(x(0.01, 0.9), c("qe"))), ("(", times(c("kB"), x(100, 1000, 1)))))),
            "thermal speed": lambda: ("sqrt", ("frac", ("(", times(n("3"), c("kB"), x(10, 9999, 1))), c("mn"))),
            "Coulomb force": lambda: ("/", ("sq", c("qe")), ("(", by(n("4"), ("pi",), c("eps0"), ("(", ("sq", ten(1, 9, -15, -9)))))),
            "Bohr radius": lambda: ("/", by(n("4"), ("pi",), c("eps0"), ("sq", c("hbar"))), ("(", by(c("me"), ("sq", c("qe"))))),
            "fine-structure constant": lambda: ("/", ("sq", c("qe")), ("(", by(n("4"), ("pi",), c("eps0"), c("hbar"), c("c")))),
            "Rydberg constant": lambda: ("/", by(c("me"), ("^", c("qe"), n("4"))), ("(", by(n("8"), ("sq", c("eps0")), ("cu", c("h")), c("c")))),
            "speed of light": lambda: ("/", n("1"), ("sqrt", ("(", by(c("eps0"), c("mu0"))))),
            "Stefan-Boltzmann constant": lambda: ("/", by(n("2"), ("^", ("pi",), n("5")), ("^", c("kB"), n("4"))), ("(", by(n("15"), ("cu", c("h")), ("sq", c("c"))))),
            "Wien peak": lambda: ("/", by(c("h"), c("c")), ("(", times(n("4.965114231744"), c("kB"), x(300, 9000, 0)))),
            "Planck law": lambda: (lambda f, t: ("/", ("/", by(n("2"), c("h"), ("cu", ("(", f))), ("sq", c("c"))), ("(", ("-", ("exp", ("(", ("/", ("*", c("h"), f), ("(", ("*", c("kB"), t))))), n("1")))))(ten(1, 9, 13, 14), x(300, 9000, 0)),
            "gravity": lambda: ("/", times(c("G"), ten(1, 9, 20, 30), ten(1, 9, 20, 24)), ("sq", ("(", ten(1, 9, 8, 11)))),
            "orbital period": lambda: ("*", by(n("2"), ("pi",)), ("sqrt", ("frac", ("cu", ("(", ten(1, 9, 9, 12))), ("(", times(c("G"), ten(1, 9, 29, 31)))))),
            "Schwarzschild radius": lambda: ("/", ("*", by(n("2"), c("G")), ten(1, 9, 24, 36)), ("sq", c("c"))),
            "decays per second": lambda: ("*", ("frac", ("ln", n("2")), ("(", times(x(1, 90), n("86400")))), ("*", ("/", x(1, 9), n(str(r.randint(20, 240)))), c("NA"))),
            "Compton shift": lambda: ("*", ("frac", c("h"), ("(", by(c("me"), c("c")))), ("(", ("-", n("1"), ("cos", x(1, 179, 1))))),
            "gas pressure": lambda: ("/", times(x(0.1, 9), c("NA"), c("kB"), x(200, 900, 2)), x(0.001, 0.9)),
            "Bohr magneton": lambda: ("/", by(c("qe"), c("hbar")), ("(", by(n("2"), c("me")))),
            "plasma frequency": lambda: ("sqrt", ("frac", ("(", ("*", ten(1, 9, 15, 26), ("sq", c("qe")))), ("(", by(c("eps0"), c("me"))))),
            "magnetic field": lambda: ("/", ("*", c("mu0"), x(1, 900, 1)), ("(", ("*", by(n("2"), ("pi",)), x(0.001, 2)))),
            "neutron and proton": lambda: ("/", ("*", ("(", ("-", c("mn"), c("mp"))), ("sq", c("c"))), c("qe")),
            "photon momentum": lambda: ("*", c("hbar"), ("frac", ("(", by(n("2"), ("pi",))), ten(1, 9, -9, -7))),
            "nuclear density": lambda: ("/", c("u"), ("(", ("*", ("frac", by(n("4"), ("pi",)), n("3")), ("cu", ("(", ten(1, 2, -15, -15)))))),
        }
        MEV = {
            "deuteron binding energy": lambda: ("-", ("+", c("mp"), c("mn")), c("md")),
            "alpha binding energy": lambda: ("-", ("+", by(n("2"), c("mp")), by(n("2"), c("mn"))), c("ma")),
            "Coulomb barrier": lambda: ("/", times(by(c("alpha"), c("hbarc")), n(str(r.randint(1, 20))), n(str(r.randint(20, 92)))), ("(", ("*", x(1.1, 1.3), ("(", ("+", ("cbrt", n(str(r.randint(4, 60)))), ("cbrt", n(str(r.randint(60, 240))))))))),
            "wavelength from energy": lambda: ("/", by(n("2"), ("pi",), c("hbarc")), ("sqrt", ("(", ("+", ("sq", x(1, 900)), times(n("2"), x(1, 900), c("me")))))),
            "particle in a box": lambda: ("/", ("*", ("sq", c("hbarc")), ("sq", ("pi",))), ("(", ("*", by(n("2"), c("mn")), ("sq", x(1, 12))))),
            "semi-empirical mass": lambda: (lambda A, Z: ("-", ("-", ("-", ("*", n("15.75"), A), ("*", n("17.8"), ("^", A, ("(", ("frac", n("2"), n("3")))))), ("/", ("*", n("0.711"), ("sq", Z)), ("cbrt", A))), ("/", ("*", n("23.7"), ("sq", ("(", ("-", A, ("*", n("2"), Z))))), A)))(n(str(r.randint(20, 250))), n(str(r.randint(10, 100)))),
            "proton speed": lambda: ("sqrt", ("(", ("-", n("1"), ("sq", ("(", ("frac", c("mp"), ("(", ("+", c("mp"), x(1, 900, 1))))))))),
            "lifetime from width": lambda: ("/", c("hbar"), ten(1, 9, -9, 3)),
            "thermal energy": lambda: ("*", c("kB"), ten(1, 9, 5, 9)),
            "Q value": lambda: ("beside", ("(", ("-", n("4.002603"), x(3.9, 4.0, 6))), c("u")),
            "threshold": lambda: ("*", by(n("6"), c("mp")), ("(", ("+", n("1"), ("frac", x(1, 200, 1), c("mp"))))),
            "magnetic moment energy": lambda: times(n("2.7928"), c("muN"), x(0.1, 20, 2)),
            "barrier exponent": lambda: ("/", by(n("2"), ("sqrt", ("(", by(n("2"), c("ma"), ("(", x(1, 25, 2)))))), c("hbarc")),
            "pair threshold": lambda: by(n("2"), c("me"), ("(", ("+", n("1"), ("frac", c("me"), c("ma"))))),
            "atoms in a gram": lambda: ("frac", c("NA"), n(str(r.randint(1, 240)))),
            "photon": lambda: ("/", by(n("2"), ("pi",), c("hbar")), ten(1, 9, -21, -18)),
        }
        for s, formulas in ((deg, SI), (mev, MEV)):
            for name, make in formulas.items():
                for _ in range(max(4, round(6 * self.scale))): self.add("physics: " + name, make(), s)

if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--seed", type=int, default=2026); a.add_argument("--scale", type=float, default=1); a.add_argument("--out", default=str(Path(__file__).with_name("expected.tsv")))
    o = a.parse_args()
    maker = Maker(o.seed, o.scale)
    maker.everything()
    Path(o.out).write_text("".join(f"{g}\t{k}\t{v}\n" for k, (g, v) in maker.rows.items()))
    print(f"{len(maker.rows)} cases; {maker.skipped} left out as too close to call or out of range")
