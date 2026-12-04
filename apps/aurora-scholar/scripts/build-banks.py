#!/usr/bin/env python3
"""
Generates src/data/banks/*.json (the offline KCSE question banks).
Every numeric answer is COMPUTED here (and calculus is checked with sympy),
so the worked solutions cannot drift from the maths. Re-run after editing:
    python3 scripts/build-banks.py
"""
import json
import math
import os
import re

from sympy import Rational, diff, integrate, pi, simplify, solve, symbols, sympify

x, t = symbols("x t")
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "data", "banks")
os.makedirs(OUT, exist_ok=True)

TITLES = [
    "Step 1: Identify Given Values & SI Units",
    "Step 2: Select the Core Formula",
    "Step 3: Substitution & Algebra",
    "Step 4: Final Answer with Units",
]
MARKS = ["B1", "M1", "M1", "A1"]  # KNEC style: B = independent mark, M = method, A = accuracy


def num(v, sf=4):
    """Format a number to sf significant figures without trailing zeros."""
    if v == 0:
        return "0"
    s = f"{v:.{sf}g}"
    if "e" in s:
        s = f"{v:.{sf}f}".rstrip("0").rstrip(".")
    return s


def sci(v, sf=3):
    """LaTeX scientific notation, e.g. 1.20 \\times 10^{23}."""
    exp = int(math.floor(math.log10(abs(v))))
    mant = v / 10**exp
    return f"{mant:.{sf - 1}f} \\times 10^{{{exp}}}"


def fill(template, **vals):
    for k, v in vals.items():
        template = template.replace(f"<<{k}>>", str(v))
    assert "<<" not in template, template
    return template


banks = {"physics": [], "mathematics": [], "chemistry": []}
_counts = {}


def add(subject, topic, subtopic, difficulty, prompt, given, formula, working, final, answer, value, unit="", tol=0.01):
    key = subject[:3]
    _counts[key] = _counts.get(key, 0) + 1
    banks[subject].append(
        {
            "id": f"{key}-{_counts[key]:02d}",
            "subject": subject,
            "topic": topic,
            "subtopic": subtopic,
            "marks": 4,
            "difficulty": difficulty,
            "prompt": prompt,
            "steps": [{"title": TITLES[i], "mark": MARKS[i], "body": body} for i, body in enumerate([given, formula, working, final])],
            "answer": answer,
            "value": round(float(value), 6),
            "unit": unit,
            "tolerance": tol,
        }
    )


# ---------------------------------------------------------------- PHYSICS: MECHANICS
P, M = "physics", "Mechanics"
g = 10.0

a, tt = 2.5, 8.0
v = a * tt
add(P, M, "Linear motion", 1,
    fill(r"A car starts from rest and accelerates uniformly at $<<a>>\ \text{m/s}^2$ for $<<t>>\ \text{s}$. Calculate its final velocity.", a=num(a), t=num(tt)),
    fill("$u = 0\\ \\text{m/s}$ (starts from rest)\n$a = <<a>>\\ \\text{m/s}^2$\n$t = <<t>>\\ \\text{s}$\nFind: $v$ in $\\text{m/s}$", a=num(a), t=num(tt)),
    r"First equation of motion: $v = u + at$",
    fill(r"$v = 0 + (<<a>>)(<<t>>)$", a=num(a), t=num(tt)),
    fill(r"$v = <<v>>\ \text{m/s}$", v=num(v)), fill(r"<<v>>\ \text{m/s}", v=num(v)), v, "m/s")

tt = 3.0
h = 0.5 * g * tt**2
add(P, M, "Linear motion", 1,
    fill(r"A stone is dropped from the top of a tower and takes $<<t>>\ \text{s}$ to reach the ground. Find the height of the tower. (Take $g = 10\ \text{m/s}^2$ and ignore air resistance.)", t=num(tt)),
    fill("$u = 0\\ \\text{m/s}$ (dropped)\n$a = g = 10\\ \\text{m/s}^2$ (downwards)\n$t = <<t>>\\ \\text{s}$\nFind: $h$ in $\\text{m}$", t=num(tt)),
    r"Second equation of motion: $s = ut + \tfrac{1}{2}at^2$",
    fill(r"$h = 0 + \tfrac{1}{2}(10)(<<t>>)^2 = 5 \times <<t2>>$", t=num(tt), t2=num(tt**2)),
    fill(r"$h = <<h>>\ \text{m}$", h=num(h)), fill(r"<<h>>\ \text{m}", h=num(h)), h, "m")

u0, v1, tt = 30.0, 10.0, 5.0
acc = (v1 - u0) / tt
s = (v1**2 - u0**2) / (2 * acc)
assert abs(s - (u0 + v1) / 2 * tt) < 1e-9
add(P, M, "Linear motion", 2,
    fill(r"A train slows down uniformly from $<<u>>\ \text{m/s}$ to $<<v>>\ \text{m/s}$ in $<<t>>\ \text{s}$. Calculate the distance it covers in this time.", u=num(u0), v=num(v1), t=num(tt)),
    fill("$u = <<u>>\\ \\text{m/s}$, $v = <<v>>\\ \\text{m/s}$, $t = <<t>>\\ \\text{s}$\nFind: distance $s$ in $\\text{m}$", u=num(u0), v=num(v1), t=num(tt)),
    r"Distance = average velocity $\times$ time:" + "\n" + r"$s = \dfrac{u + v}{2}\,t$",
    fill(r"$s = \dfrac{<<u>> + <<v>>}{2} \times <<t>> = <<avg>> \times <<t>>$", u=num(u0), v=num(v1), t=num(tt), avg=num((u0 + v1) / 2)),
    fill(r"$s = <<s>>\ \text{m}$", s=num(s)), fill(r"<<s>>\ \text{m}", s=num(s)), s, "m")

u0 = 20.0
H = u0**2 / (2 * g)
add(P, M, "Linear motion", 2,
    fill(r"A ball is thrown vertically upwards with a speed of $<<u>>\ \text{m/s}$. Find the maximum height it reaches. (Take $g = 10\ \text{m/s}^2$.)", u=num(u0)),
    fill("$u = <<u>>\\ \\text{m/s}$ (upwards)\n$v = 0\\ \\text{m/s}$ at the highest point\n$a = -g = -10\\ \\text{m/s}^2$\nFind: $s$ (max height) in $\\text{m}$", u=num(u0)),
    r"Third equation of motion: $v^2 = u^2 + 2as$" + "\n" + r"Rearranged: $s = \dfrac{v^2 - u^2}{2a}$",
    fill(r"$s = \dfrac{0 - (<<u>>)^2}{2(-10)} = \dfrac{-<<u2>>}{-20}$", u=num(u0), u2=num(u0**2)),
    fill(r"$s = <<H>>\ \text{m}$", H=num(H)), fill(r"<<H>>\ \text{m}", H=num(H)), H, "m")

m_, a = 1200.0, 1.5
F = m_ * a
add(P, M, "Newton's laws", 1,
    fill(r"What resultant force is needed to accelerate a $<<m>>\ \text{kg}$ car at $<<a>>\ \text{m/s}^2$?", m=num(m_), a=num(a)),
    fill("$m = <<m>>\\ \\text{kg}$\n$a = <<a>>\\ \\text{m/s}^2$\nFind: resultant force $F$ in $\\text{N}$", m=num(m_), a=num(a)),
    r"Newton's second law: $F = ma$",
    fill(r"$F = (<<m>>)(<<a>>)$", m=num(m_), a=num(a)),
    fill(r"$F = <<F>>\ \text{N}$", F=num(F)), fill(r"<<F>>\ \text{N}", F=num(F)), F, "N")

m_, Fa, Ff = 5.0, 30.0, 10.0
a = (Fa - Ff) / m_
add(P, M, "Newton's laws", 2,
    fill(r"A $<<m>>\ \text{kg}$ block is pulled along a rough horizontal floor by a $<<F>>\ \text{N}$ force. The friction force is $<<f>>\ \text{N}$. Calculate the acceleration of the block.", m=num(m_), F=num(Fa), f=num(Ff)),
    fill("$m = <<m>>\\ \\text{kg}$\nApplied force $= <<F>>\\ \\text{N}$ (forward)\nFriction $= <<f>>\\ \\text{N}$ (backward)\nFind: $a$ in $\\text{m/s}^2$", m=num(m_), F=num(Fa), f=num(Ff)),
    r"Resultant force $= $ applied $-$ friction, and $F_{\text{net}} = ma$," + "\n" + r"so $a = \dfrac{F_{\text{net}}}{m}$",
    fill(r"$F_{\text{net}} = <<F>> - <<f>> = <<net>>\ \text{N}$" + "\n" + r"$a = \dfrac{<<net>>}{<<m>>}$", F=num(Fa), f=num(Ff), net=num(Fa - Ff), m=num(m_)),
    fill(r"$a = <<a>>\ \text{m/s}^2$", a=num(a)), fill(r"<<a>>\ \text{m/s}^2", a=num(a)), a, "m/s²")

m_, a = 800.0, 1.2
T = m_ * (g + a)
add(P, M, "Newton's laws", 3,
    fill(r"A lift of mass $<<m>>\ \text{kg}$ (with its passengers) accelerates upwards at $<<a>>\ \text{m/s}^2$. Find the tension in the supporting cable. (Take $g = 10\ \text{m/s}^2$.)", m=num(m_), a=num(a)),
    fill("$m = <<m>>\\ \\text{kg}$\n$a = <<a>>\\ \\text{m/s}^2$ (upwards)\n$g = 10\\ \\text{m/s}^2$\nFind: tension $T$ in $\\text{N}$", m=num(m_), a=num(a)),
    r"Net upward force $= T - mg = ma$" + "\n" + r"so $T = m(g + a)$",
    fill(r"$T = <<m>>\,(10 + <<a>>) = <<m>> \times <<ga>>$", m=num(m_), a=num(a), ga=num(g + a)),
    fill(r"$T = <<T>>\ \text{N}$", T=num(T)), fill(r"<<T>>\ \text{N}", T=num(T)), T, "N")

m_, hh, tm = 600.0, 12.0, 60.0
Pw = m_ * g * hh / tm
add(P, M, "Work, energy & power", 2,
    fill(r"A pump raises $<<m>>\ \text{kg}$ of water through a height of $<<h>>\ \text{m}$ in $1$ minute. Calculate the useful power of the pump. (Take $g = 10\ \text{m/s}^2$.)", m=num(m_), h=num(hh)),
    fill("$m = <<m>>\\ \\text{kg}$, $h = <<h>>\\ \\text{m}$\n$t = 1\\ \\text{min} = <<t>>\\ \\text{s}$ (convert to SI)\nFind: power $P$ in $\\text{W}$", m=num(m_), h=num(hh), t=num(tm)),
    r"Power $=$ work done $\div$ time:" + "\n" + r"$P = \dfrac{mgh}{t}$",
    fill(r"$P = \dfrac{<<m>> \times 10 \times <<h>>}{<<t>>} = \dfrac{<<w>>}{<<t>>}$", m=num(m_), h=num(hh), t=num(tm), w=num(m_ * g * hh)),
    fill(r"$P = <<P>>\ \text{W}$", P=num(Pw)), fill(r"<<P>>\ \text{W}", P=num(Pw)), Pw, "W")

m_, vel = 2.0, 6.0
KE = 0.5 * m_ * vel**2
add(P, M, "Work, energy & power", 1,
    fill(r"Calculate the kinetic energy of a $<<m>>\ \text{kg}$ trolley moving at $<<v>>\ \text{m/s}$.", m=num(m_), v=num(vel)),
    fill("$m = <<m>>\\ \\text{kg}$\n$v = <<v>>\\ \\text{m/s}$\nFind: kinetic energy $E_k$ in $\\text{J}$", m=num(m_), v=num(vel)),
    r"Kinetic energy: $E_k = \tfrac{1}{2}mv^2$",
    fill(r"$E_k = \tfrac{1}{2}(<<m>>)(<<v>>)^2 = \tfrac{1}{2}(<<m>>)(<<v2>>)$", m=num(m_), v=num(vel), v2=num(vel**2)),
    fill(r"$E_k = <<E>>\ \text{J}$", E=num(KE)), fill(r"<<E>>\ \text{J}", E=num(KE)), KE, "J")

hh = 20.0
vv = math.sqrt(2 * g * hh)
add(P, M, "Work, energy & power", 2,
    fill(r"A ball of mass $0.5\ \text{kg}$ is dropped from a height of $<<h>>\ \text{m}$. Using energy conservation, find its speed just before it hits the ground. (Take $g = 10\ \text{m/s}^2$ and ignore air resistance.)", h=num(hh)),
    fill("$m = 0.5\\ \\text{kg}$, $h = <<h>>\\ \\text{m}$\n$g = 10\\ \\text{m/s}^2$\nFind: speed $v$ in $\\text{m/s}$", h=num(hh)),
    r"Loss in potential energy $=$ gain in kinetic energy:" + "\n" + r"$mgh = \tfrac{1}{2}mv^2 \;\Rightarrow\; v = \sqrt{2gh}$" + "\n" + r"(the mass cancels)",
    fill(r"$v = \sqrt{2 \times 10 \times <<h>>} = \sqrt{<<p>>}$", h=num(hh), p=num(2 * g * hh)),
    fill(r"$v = <<v>>\ \text{m/s}$", v=num(vv)), fill(r"<<v>>\ \text{m/s}", v=num(vv)), vv, "m/s")

m1, u1, m2 = 3.0, 4.0, 1.0
vf = m1 * u1 / (m1 + m2)
add(P, M, "Momentum & impulse", 2,
    fill(r"A $<<m1>>\ \text{kg}$ trolley moving at $<<u>>\ \text{m/s}$ collides with a stationary $<<m2>>\ \text{kg}$ trolley. They stick together. Find their common velocity after the collision.", m1=num(m1), u=num(u1), m2=num(m2)),
    fill("$m_1 = <<m1>>\\ \\text{kg}$, $u_1 = <<u>>\\ \\text{m/s}$\n$m_2 = <<m2>>\\ \\text{kg}$, $u_2 = 0\\ \\text{m/s}$\nFind: common velocity $v$ in $\\text{m/s}$", m1=num(m1), u=num(u1), m2=num(m2)),
    r"Conservation of momentum (inelastic collision):" + "\n" + r"$m_1u_1 + m_2u_2 = (m_1 + m_2)\,v$",
    fill(r"$(<<m1>>)(<<u>>) + 0 = (<<m1>> + <<m2>>)\,v \;\Rightarrow\; <<p>> = <<M>>\,v$", m1=num(m1), u=num(u1), m2=num(m2), p=num(m1 * u1), M=num(m1 + m2)),
    fill(r"$v = <<v>>\ \text{m/s}$", v=num(vf)), fill(r"<<v>>\ \text{m/s}", v=num(vf)), vf, "m/s")

m_, ui, vi, dt = 0.2, 15.0, 10.0, 0.02
F = m_ * (vi - (-ui)) / dt
add(P, M, "Momentum & impulse", 3,
    fill(r"A $<<m>>\ \text{kg}$ ball hits a wall at $<<u>>\ \text{m/s}$ and rebounds at $<<v>>\ \text{m/s}$. The contact time is $<<t>>\ \text{s}$. Calculate the average force exerted on the ball by the wall.", m=num(m_), u=num(ui), v=num(vi), t=num(dt)),
    fill("$m = <<m>>\\ \\text{kg}$, $\\Delta t = <<t>>\\ \\text{s}$\nTake the rebound direction as positive:\n$u = -<<u>>\\ \\text{m/s}$ (towards the wall), $v = +<<v>>\\ \\text{m/s}$\nFind: force $F$ in $\\text{N}$", m=num(m_), t=num(dt), u=num(ui), v=num(vi)),
    r"Force = rate of change of momentum:" + "\n" + r"$F = \dfrac{m(v - u)}{\Delta t}$",
    fill(r"$F = \dfrac{<<m>>\,[\,<<v>> - (-<<u>>)\,]}{<<t>>} = \dfrac{<<m>> \times <<d>>}{<<t>>}$", m=num(m_), v=num(vi), u=num(ui), t=num(dt), d=num(vi + ui)),
    fill(r"$F = <<F>>\ \text{N}$ (away from the wall)", F=num(F)), fill(r"<<F>>\ \text{N}", F=num(F)), F, "N")

# ---------------------------------------------------------------- PHYSICS: ELECTROMAGNETISM
E = "Electromagnetism"
V, R = 6.0, 12.0
I = V / R
add(P, E, "Current electricity", 1,
    fill(r"A $<<R>>\ \Omega$ resistor is connected across a $<<V>>\ \text{V}$ battery. Find the current flowing.", R=num(R), V=num(V)),
    fill("$R = <<R>>\\ \\Omega$\n$V = <<V>>\\ \\text{V}$\nFind: current $I$ in $\\text{A}$", R=num(R), V=num(V)),
    r"Ohm's law: $V = IR \;\Rightarrow\; I = \dfrac{V}{R}$",
    fill(r"$I = \dfrac{<<V>>}{<<R>>}$", V=num(V), R=num(R)),
    fill(r"$I = <<I>>\ \text{A}$", I=num(I)), fill(r"<<I>>\ \text{A}", I=num(I)), I, "A")

Q, mins = 90.0, 3.0
I = Q / (mins * 60)
add(P, E, "Current electricity", 1,
    fill(r"A charge of $<<Q>>\ \text{C}$ flows through a lamp in $<<m>>$ minutes. Calculate the current.", Q=num(Q), m=num(mins)),
    fill("$Q = <<Q>>\\ \\text{C}$\n$t = <<m>>\\ \\text{min} = <<s>>\\ \\text{s}$ (convert to SI)\nFind: $I$ in $\\text{A}$", Q=num(Q), m=num(mins), s=num(mins * 60)),
    r"Current is the rate of flow of charge: $I = \dfrac{Q}{t}$",
    fill(r"$I = \dfrac{<<Q>>}{<<s>>}$", Q=num(Q), s=num(mins * 60)),
    fill(r"$I = <<I>>\ \text{A}$", I=num(I)), fill(r"<<I>>\ \text{A}", I=num(I)), I, "A")

Pw, V = 2400.0, 240.0
I = Pw / V
add(P, E, "Current electricity", 2,
    fill(r"An electric heater is rated $<<P>>\ \text{W}$, $<<V>>\ \text{V}$. Calculate the current it draws when working normally.", P=num(Pw), V=num(V)),
    fill("$P = <<P>>\\ \\text{W}$\n$V = <<V>>\\ \\text{V}$\nFind: $I$ in $\\text{A}$", P=num(Pw), V=num(V)),
    r"Electrical power: $P = IV \;\Rightarrow\; I = \dfrac{P}{V}$",
    fill(r"$I = \dfrac{<<P>>}{<<V>>}$", P=num(Pw), V=num(V)),
    fill(r"$I = <<I>>\ \text{A}$", I=num(I)), fill(r"<<I>>\ \text{A}", I=num(I)), I, "A")

emf, r_, R = 1.5, 0.5, 2.5
I = emf / (R + r_)
add(P, E, "Current electricity", 3,
    fill(r"A cell of e.m.f. $<<e>>\ \text{V}$ and internal resistance $<<r>>\ \Omega$ is connected to a $<<R>>\ \Omega$ resistor. Calculate the current in the circuit.", e=num(emf), r=num(r_), R=num(R)),
    fill("$\\varepsilon = <<e>>\\ \\text{V}$\n$r = <<r>>\\ \\Omega$ (internal)\n$R = <<R>>\\ \\Omega$ (external)\nFind: $I$ in $\\text{A}$", e=num(emf), r=num(r_), R=num(R)),
    r"e.m.f. $= I(R + r)$, so $I = \dfrac{\varepsilon}{R + r}$",
    fill(r"$I = \dfrac{<<e>>}{<<R>> + <<r>>} = \dfrac{<<e>>}{<<T>>}$", e=num(emf), R=num(R), r=num(r_), T=num(R + r_)),
    fill(r"$I = <<I>>\ \text{A}$", I=num(I)), fill(r"<<I>>\ \text{A}", I=num(I)), I, "A")

Pw, hrs, days, rate = 60.0, 5.0, 30.0, 25.0
kwh = Pw / 1000 * hrs * days
cost = kwh * rate
add(P, E, "Current electricity", 2,
    fill(r"A $<<P>>\ \text{W}$ bulb is switched on for $<<h>>$ hours every day. Calculate the cost of using it for $<<d>>$ days if electricity costs Ksh $<<r>>$ per kWh.", P=num(Pw), h=num(hrs), d=num(days), r=num(rate)),
    fill("$P = <<P>>\\ \\text{W} = <<kw>>\\ \\text{kW}$ (convert to kW)\n$t = <<h>> \\times <<d>> = <<th>>\\ \\text{h}$\nRate $=$ Ksh $<<r>>$ per kWh\nFind: total cost", P=num(Pw), kw=num(Pw / 1000), h=num(hrs), d=num(days), th=num(hrs * days), r=num(rate)),
    r"Energy (kWh) $=$ power (kW) $\times$ time (h)" + "\n" + r"Cost $=$ energy $\times$ rate",
    fill(r"Energy $= <<kw>> \times <<th>> = <<kwh>>\ \text{kWh}$" + "\n" + r"Cost $= <<kwh>> \times <<r>>$", kw=num(Pw / 1000), th=num(hrs * days), kwh=num(kwh), r=num(rate)),
    fill(r"Cost $= \text{Ksh } <<c>>$", c=num(cost)), fill(r"\text{Ksh } <<c>>", c=num(cost)), cost, "Ksh")

R1, R2 = 6.0, 3.0
Rp = R1 * R2 / (R1 + R2)
add(P, E, "Resistor networks", 2,
    fill(r"Two resistors of $<<a>>\ \Omega$ and $<<b>>\ \Omega$ are connected in parallel. Find their combined resistance.", a=num(R1), b=num(R2)),
    fill("$R_1 = <<a>>\\ \\Omega$\n$R_2 = <<b>>\\ \\Omega$\nArrangement: parallel\nFind: $R_{\\text{total}}$ in $\\Omega$", a=num(R1), b=num(R2)),
    r"Parallel resistors: $\dfrac{1}{R_T} = \dfrac{1}{R_1} + \dfrac{1}{R_2}$",
    fill(r"$\dfrac{1}{R_T} = \dfrac{1}{<<a>>} + \dfrac{1}{<<b>>} = \dfrac{1 + 2}{<<a>>} = \dfrac{3}{<<a>>} \;\Rightarrow\; R_T = \dfrac{<<a>>}{3}$", a=num(R1), b=num(R2)),
    fill(r"$R_T = <<r>>\ \Omega$", r=num(Rp)), fill(r"<<r>>\ \Omega", r=num(Rp)), Rp, "Ω")
assert R1 == 6 and R2 == 3  # the worked line above relies on these values

Rs, Vb = 4.0, 12.0
Rtot = Rs + Rp
I = Vb / Rtot
add(P, E, "Resistor networks", 3,
    fill(r"A $<<s>>\ \Omega$ resistor is in series with a parallel pair of $6\ \Omega$ and $3\ \Omega$ resistors. The combination is connected to a $<<V>>\ \text{V}$ supply. Find the total current drawn from the supply.", s=num(Rs), V=num(Vb)),
    fill("Series resistor $= <<s>>\\ \\Omega$\nParallel pair: $6\\ \\Omega$ and $3\\ \\Omega$\n$V = <<V>>\\ \\text{V}$\nFind: total current $I$ in $\\text{A}$", s=num(Rs), V=num(Vb)),
    r"First reduce the parallel pair: $R_P = \dfrac{R_1R_2}{R_1 + R_2}$" + "\n" + r"Then series: $R_T = R_s + R_P$, and $I = \dfrac{V}{R_T}$",
    fill(r"$R_P = \dfrac{6 \times 3}{6 + 3} = 2\ \Omega$" + "\n" + r"$R_T = <<s>> + 2 = <<T>>\ \Omega$" + "\n" + r"$I = \dfrac{<<V>>}{<<T>>}$", s=num(Rs), T=num(Rtot), V=num(Vb)),
    fill(r"$I = <<I>>\ \text{A}$", I=num(I)), fill(r"<<I>>\ \text{A}", I=num(I)), I, "A")

Vp, Np, Ns = 240.0, 1200.0, 120.0
Vs = Vp * Ns / Np
add(P, E, "Induction & magnetic force", 2,
    fill(r"The primary coil of an ideal transformer has $<<np>>$ turns and is connected to a $<<vp>>\ \text{V}$ a.c. supply. The secondary coil has $<<ns>>$ turns. Calculate the secondary voltage.", np=num(Np), vp=num(Vp), ns=num(Ns)),
    fill("$N_p = <<np>>$ turns, $V_p = <<vp>>\\ \\text{V}$\n$N_s = <<ns>>$ turns\nFind: $V_s$ in $\\text{V}$", np=num(Np), vp=num(Vp), ns=num(Ns)),
    r"Transformer equation: $\dfrac{V_s}{V_p} = \dfrac{N_s}{N_p}$" + "\n" + r"so $V_s = V_p \times \dfrac{N_s}{N_p}$",
    fill(r"$V_s = <<vp>> \times \dfrac{<<ns>>}{<<np>>}$", vp=num(Vp), ns=num(Ns), np=num(Np)),
    fill(r"$V_s = <<v>>\ \text{V}$", v=num(Vs)), fill(r"<<v>>\ \text{V}", v=num(Vs)), Vs, "V")

Vp, Vs, Is = 240.0, 12.0, 5.0
Ip = Vs * Is / Vp
add(P, E, "Induction & magnetic force", 3,
    fill(r"A $100\%$ efficient step-down transformer changes $<<vp>>\ \text{V}$ to $<<vs>>\ \text{V}$. The current in the secondary coil is $<<is>>\ \text{A}$. Find the current in the primary coil.", vp=num(Vp), vs=num(Vs), **{"is": num(Is)}),
    fill("$V_p = <<vp>>\\ \\text{V}$, $V_s = <<vs>>\\ \\text{V}$\n$I_s = <<is>>\\ \\text{A}$\nEfficiency $= 100\\%$\nFind: $I_p$ in $\\text{A}$", vp=num(Vp), vs=num(Vs), **{"is": num(Is)}),
    r"For an ideal transformer, power in $=$ power out:" + "\n" + r"$I_pV_p = I_sV_s \;\Rightarrow\; I_p = \dfrac{I_sV_s}{V_p}$",
    fill(r"$I_p = \dfrac{<<is>> \times <<vs>>}{<<vp>>} = \dfrac{<<w>>}{<<vp>>}$", vp=num(Vp), vs=num(Vs), w=num(Is * Vs), **{"is": num(Is)}),
    fill(r"$I_p = <<i>>\ \text{A}$", i=num(Ip)), fill(r"<<i>>\ \text{A}", i=num(Ip)), Ip, "A")

B, I, L = 0.25, 3.0, 0.40
F = B * I * L
add(P, E, "Induction & magnetic force", 2,
    fill(r"A straight wire of length $<<L>>\ \text{m}$ carries a current of $<<I>>\ \text{A}$ at right angles to a magnetic field of flux density $<<B>>\ \text{T}$. Calculate the force on the wire.", L=num(L), I=num(I), B=num(B)),
    fill("$L = <<L>>\\ \\text{m}$, $I = <<I>>\\ \\text{A}$\n$B = <<B>>\\ \\text{T}$, angle $= 90^\\circ$\nFind: force $F$ in $\\text{N}$", L=num(L), I=num(I), B=num(B)),
    r"Force on a current-carrying conductor: $F = BIL\sin\theta$" + "\n" + r"with $\theta = 90^\circ$, $\sin\theta = 1$",
    fill(r"$F = (<<B>>)(<<I>>)(<<L>>)(1)$", B=num(B), I=num(I), L=num(L)),
    fill(r"$F = <<F>>\ \text{N}$", F=num(F)), fill(r"<<F>>\ \text{N}", F=num(F)), F, "N")

# ---------------------------------------------------------------- MATHEMATICS: CALCULUS
S, C = "mathematics", "Calculus"
NOUNITS_GIVEN = "No physical units here, so treat all quantities as pure numbers.\n"


def verify(expr, expected, at=None):
    val = expr if at is None else expr.subs(x, at)
    assert simplify(val - sympify(expected)) == 0, (expr, val, expected)


y = 3 * x**4 - 5 * x**2 + 7 * x - 2
dy = diff(y, x)
verify(dy, 12 * x**3 - 10 * x + 7)
val = dy.subs(x, 2)
assert val == 83
add(S, C, "Differentiation", 1,
    r"Differentiate $y = 3x^4 - 5x^2 + 7x - 2$ with respect to $x$ and find the value of $\dfrac{dy}{dx}$ when $x = 2$.",
    NOUNITS_GIVEN + r"$y = 3x^4 - 5x^2 + 7x - 2$" + "\n" + r"Find: $\dfrac{dy}{dx}$, then evaluate at $x = 2$",
    r"Power rule: $\dfrac{d}{dx}(ax^n) = nax^{n-1}$, and a constant differentiates to $0$.",
    r"$\dfrac{dy}{dx} = 12x^3 - 10x + 7$" + "\n" + r"At $x = 2$: $12(2)^3 - 10(2) + 7 = 96 - 20 + 7$",
    r"$\dfrac{dy}{dx} = 12x^3 - 10x + 7$, and at $x = 2$ it equals $83$",
    "83", val)

y = (2 * x + 1) ** 5
dy = diff(y, x)
verify(dy, 10 * (2 * x + 1) ** 4)
val = dy.subs(x, 0)
assert val == 10
add(S, C, "Differentiation", 2,
    r"Given $y = (2x + 1)^5$, find $\dfrac{dy}{dx}$ and its value at $x = 0$.",
    NOUNITS_GIVEN + r"$y = (2x + 1)^5$ is a function of a function." + "\n" + r"Let $u = 2x + 1$, so $y = u^5$",
    r"Chain rule: $\dfrac{dy}{dx} = \dfrac{dy}{du} \times \dfrac{du}{dx}$",
    r"$\dfrac{dy}{du} = 5u^4$ and $\dfrac{du}{dx} = 2$" + "\n" + r"$\dfrac{dy}{dx} = 5(2x+1)^4 \times 2 = 10(2x+1)^4$" + "\n" + r"At $x = 0$: $10(1)^4$",
    r"$\dfrac{dy}{dx} = 10(2x+1)^4$, which equals $10$ at $x = 0$",
    "10", val)

y = x**2 * (3 * x - 1)
dy = diff(y, x)
verify(dy, 9 * x**2 - 2 * x)
val = dy.subs(x, 1)
assert val == 7
add(S, C, "Differentiation", 2,
    r"Differentiate $y = x^2(3x - 1)$ using the product rule, then find the gradient when $x = 1$.",
    NOUNITS_GIVEN + r"Let $u = x^2$ and $v = 3x - 1$" + "\n" + r"Find: $\dfrac{dy}{dx}$ at $x = 1$",
    r"Product rule: $\dfrac{dy}{dx} = u'v + uv'$",
    r"$u' = 2x$, $v' = 3$" + "\n" + r"$\dfrac{dy}{dx} = 2x(3x - 1) + x^2(3) = 6x^2 - 2x + 3x^2 = 9x^2 - 2x$" + "\n" + r"At $x = 1$: $9 - 2$",
    r"$\dfrac{dy}{dx} = 9x^2 - 2x$, so the gradient at $x = 1$ is $7$",
    "7", val)

y = x / (x + 1)
dy = simplify(diff(y, x))
verify(dy, 1 / (x + 1) ** 2)
val = dy.subs(x, 1)
assert val == Rational(1, 4)
add(S, C, "Differentiation", 3,
    r"Differentiate $y = \dfrac{x}{x + 1}$ and find the gradient at $x = 1$.",
    NOUNITS_GIVEN + r"Let $u = x$ and $v = x + 1$" + "\n" + r"Find: $\dfrac{dy}{dx}$ at $x = 1$",
    r"Quotient rule: $\dfrac{dy}{dx} = \dfrac{vu' - uv'}{v^2}$",
    r"$u' = 1$, $v' = 1$" + "\n" + r"$\dfrac{dy}{dx} = \dfrac{(x+1)(1) - x(1)}{(x+1)^2} = \dfrac{1}{(x+1)^2}$" + "\n" + r"At $x = 1$: $\dfrac{1}{2^2}$",
    r"$\dfrac{dy}{dx} = \dfrac{1}{(x+1)^2}$, so the gradient at $x = 1$ is $\dfrac{1}{4} = 0.25$",
    r"\dfrac{1}{4}", float(val))

y = x**3 - 4 * x
dy = diff(y, x)
val = dy.subs(x, 2)
assert y.subs(x, 2) == 0 and val == 8
add(S, C, "Differentiation", 1,
    r"Find the gradient of the curve $y = x^3 - 4x$ at the point $(2, 0)$.",
    NOUNITS_GIVEN + r"Curve: $y = x^3 - 4x$" + "\n" + r"Point: $(2, 0)$, so $x = 2$" + "\n" + r"Find: gradient $= \dfrac{dy}{dx}$ at $x = 2$",
    r"The gradient of a curve at a point is the value of $\dfrac{dy}{dx}$ there.",
    r"$\dfrac{dy}{dx} = 3x^2 - 4$" + "\n" + r"At $x = 2$: $3(2)^2 - 4 = 12 - 4$",
    r"Gradient $= 8$",
    "8", val)

# Applications
y = x**3 - 6 * x**2 + 9 * x + 1
dy = diff(y, x)
sols = sorted(solve(dy, x))
assert sols == [1, 3]
d2 = diff(y, x, 2)
assert d2.subs(x, 1) < 0 and d2.subs(x, 3) > 0
ymax = y.subs(x, 1)
assert ymax == 5 and y.subs(x, 3) == 1
add(S, C, "Applications of differentiation", 3,
    r"The curve $y = x^3 - 6x^2 + 9x + 1$ has a maximum and a minimum point. Find the maximum value of $y$.",
    NOUNITS_GIVEN + r"$y = x^3 - 6x^2 + 9x + 1$" + "\n" + r"Find: the maximum value of $y$",
    r"At a stationary point $\dfrac{dy}{dx} = 0$." + "\n" + r"Test with $\dfrac{d^2y}{dx^2}$: negative $\Rightarrow$ maximum, positive $\Rightarrow$ minimum.",
    r"$\dfrac{dy}{dx} = 3x^2 - 12x + 9 = 3(x-1)(x-3) = 0 \Rightarrow x = 1$ or $x = 3$" + "\n" + r"$\dfrac{d^2y}{dx^2} = 6x - 12$: at $x = 1$ it is $-6 < 0$ (maximum)" + "\n" + r"$y(1) = 1 - 6 + 9 + 1$",
    r"Maximum value of $y$ is $5$ (at the point $(1, 5)$; the minimum is $(3, 1)$)",
    "5", ymax)

s_ = t**3 - 6 * t**2 + 9 * t
v_ = diff(s_, t)
a_ = diff(v_, t)
assert sorted(solve(v_, t)) == [1, 3]
val = a_.subs(t, 3)
assert val == 6
add(S, C, "Applications of differentiation", 3,
    r"A particle moves in a straight line so that its displacement is $s = t^3 - 6t^2 + 9t$ metres after $t$ seconds. Find its acceleration the second time it is momentarily at rest.",
    r"$s = t^3 - 6t^2 + 9t$ (m), $t$ in seconds" + "\n" + r"At rest means velocity $v = 0$" + "\n" + r"Find: acceleration $a$ in $\text{m/s}^2$",
    r"Velocity $v = \dfrac{ds}{dt}$, acceleration $a = \dfrac{dv}{dt}$",
    r"$v = 3t^2 - 12t + 9 = 3(t-1)(t-3) = 0 \Rightarrow t = 1$ or $t = 3$" + "\n" + r"Second time at rest: $t = 3$" + "\n" + r"$a = 6t - 12 = 6(3) - 12$",
    r"$a = 6\ \text{m/s}^2$", r"6\ \text{m/s}^2", val, "m/s²")

A_ = x * (20 - x)
dA = diff(A_, x)
assert solve(dA, x) == [10] and A_.subs(x, 10) == 100
add(S, C, "Applications of differentiation", 3,
    r"A rectangle has a perimeter of $40\ \text{cm}$. Find the largest possible area of the rectangle.",
    r"Perimeter $= 40\ \text{cm}$, so length $+$ width $= 20$" + "\n" + r"Let the width be $x$ cm, so the length is $(20 - x)$ cm" + "\n" + r"Find: maximum area in $\text{cm}^2$",
    r"Area $A = x(20 - x) = 20x - x^2$." + "\n" + r"Maximum when $\dfrac{dA}{dx} = 0$.",
    r"$\dfrac{dA}{dx} = 20 - 2x = 0 \Rightarrow x = 10$ (a square), and $\dfrac{d^2A}{dx^2} = -2 < 0$ confirms a maximum" + "\n" + r"$A = 10(20 - 10)$",
    r"Maximum area $= 100\ \text{cm}^2$", r"100\ \text{cm}^2", 100, "cm²")

y = x**2 - 3 * x + 2
m = diff(y, x).subs(x, 3)
c = y.subs(x, 3) - m * 3
assert m == 3 and y.subs(x, 3) == 2 and c == -7
add(S, C, "Applications of differentiation", 3,
    r"Find the equation of the tangent to the curve $y = x^2 - 3x + 2$ at the point where $x = 3$. State where this tangent cuts the $y$-axis.",
    NOUNITS_GIVEN + r"$y = x^2 - 3x + 2$, $x = 3$" + "\n" + r"When $x = 3$: $y = 9 - 9 + 2 = 2$, so the point is $(3, 2)$" + "\n" + r"Find: the tangent's $y$-intercept",
    r"Gradient $m = \dfrac{dy}{dx}$ at the point; tangent: $y - y_1 = m(x - x_1)$",
    r"$\dfrac{dy}{dx} = 2x - 3 \Rightarrow m = 2(3) - 3 = 3$" + "\n" + r"$y - 2 = 3(x - 3) \Rightarrow y = 3x - 7$" + "\n" + r"Cuts the $y$-axis where $x = 0$",
    r"Tangent: $y = 3x - 7$, cutting the $y$-axis at $y = -7$",
    "-7", c)

# Integration
f = 6 * x**2 - 4 * x + 3
val = integrate(f, (x, 1, 3))
assert val == 42
add(S, C, "Integration", 2,
    r"Evaluate $\displaystyle\int_1^3 (6x^2 - 4x + 3)\,dx$.",
    NOUNITS_GIVEN + r"Integrand: $6x^2 - 4x + 3$" + "\n" + r"Limits: $x = 1$ to $x = 3$",
    r"Power rule: $\displaystyle\int ax^n\,dx = \dfrac{ax^{n+1}}{n+1} + c$, then $[F(x)]_a^b = F(b) - F(a)$",
    r"$\displaystyle\int (6x^2 - 4x + 3)\,dx = 2x^3 - 2x^2 + 3x$" + "\n" + r"$F(3) = 54 - 18 + 9 = 45$ and $F(1) = 2 - 2 + 3 = 3$" + "\n" + r"$45 - 3$",
    r"The integral equals $42$", "42", val)

val = integrate(x**2, (x, 0, 3))
assert val == 9
add(S, C, "Integration", 2,
    r"Find the area enclosed by the curve $y = x^2$, the $x$-axis and the lines $x = 0$ and $x = 3$.",
    NOUNITS_GIVEN + r"Curve: $y = x^2$, boundaries $x = 0$ and $x = 3$" + "\n" + r"Find: area (square units)",
    r"Area under a curve: $A = \displaystyle\int_a^b y\,dx$",
    r"$A = \displaystyle\int_0^3 x^2\,dx = \left[\dfrac{x^3}{3}\right]_0^3 = \dfrac{27}{3} - 0$",
    r"Area $= 9$ square units", "9", val, "sq. units")

val = integrate(2 * x - x**2, (x, 0, 2))
assert val == Rational(4, 3) and solve(2 * x - x**2, x) == [0, 2]
add(S, C, "Integration", 3,
    r"Find the area enclosed between the line $y = 2x$ and the curve $y = x^2$.",
    NOUNITS_GIVEN + r"Line: $y = 2x$; curve: $y = x^2$" + "\n" + r"They meet where $x^2 = 2x \Rightarrow x = 0$ or $x = 2$" + "\n" + r"Between $x = 0$ and $2$ the line is above the curve",
    r"Area between curves: $A = \displaystyle\int_a^b (y_{\text{top}} - y_{\text{bottom}})\,dx$",
    r"$A = \displaystyle\int_0^2 (2x - x^2)\,dx = \left[x^2 - \dfrac{x^3}{3}\right]_0^2 = 4 - \dfrac{8}{3}$",
    r"Area $= \dfrac{4}{3} \approx 1.33$ square units", r"\dfrac{4}{3}", float(val), "sq. units")

val = integrate(4 / x**2, (x, 1, 2))
assert val == 2
add(S, C, "Integration", 2,
    r"Evaluate $\displaystyle\int_1^2 \dfrac{4}{x^2}\,dx$.",
    NOUNITS_GIVEN + r"Rewrite $\dfrac{4}{x^2} = 4x^{-2}$" + "\n" + r"Limits: $x = 1$ to $x = 2$",
    r"$\displaystyle\int ax^n\,dx = \dfrac{ax^{n+1}}{n+1} + c \quad (n \neq -1)$",
    r"$\displaystyle\int 4x^{-2}\,dx = \dfrac{4x^{-1}}{-1} = -\dfrac{4}{x}$" + "\n" + r"$\left[-\dfrac{4}{x}\right]_1^2 = \left(-\dfrac{4}{2}\right) - \left(-\dfrac{4}{1}\right) = -2 + 4$",
    r"The integral equals $2$", "2", val)

val = pi * integrate(x**4, (x, 0, 2))
assert simplify(val - 32 * pi / 5) == 0
add(S, C, "Integration", 3,
    r"The region under $y = x^2$ from $x = 0$ to $x = 2$ is rotated through $360^\circ$ about the $x$-axis. Find the volume generated, in terms of $\pi$ and as a decimal.",
    NOUNITS_GIVEN + r"Curve: $y = x^2$, so $y^2 = x^4$" + "\n" + r"Limits: $x = 0$ to $x = 2$, rotation about the $x$-axis",
    r"Volume of revolution about the $x$-axis: $V = \pi\displaystyle\int_a^b y^2\,dx$",
    r"$V = \pi\displaystyle\int_0^2 x^4\,dx = \pi\left[\dfrac{x^5}{5}\right]_0^2 = \pi \times \dfrac{32}{5}$",
    r"$V = \dfrac{32\pi}{5} \approx 20.1$ cubic units", r"\dfrac{32\pi}{5}", float(val), "cu. units")

dydx = 4 * x - 3
yy = integrate(dydx, x) + symbols("c")
c = solve(yy.subs(x, 1) - 2, symbols("c"))[0]
curve = integrate(dydx, x) + c
assert c == 3 and curve.subs(x, 2) == 5
add(S, C, "Integration", 3,
    r"A curve has gradient $\dfrac{dy}{dx} = 4x - 3$ and passes through the point $(1, 2)$. Find the equation of the curve and the value of $y$ when $x = 2$.",
    NOUNITS_GIVEN + r"$\dfrac{dy}{dx} = 4x - 3$" + "\n" + r"The curve passes through $(1, 2)$" + "\n" + r"Find: $y$ when $x = 2$",
    r"Integrate to recover $y$: $y = \displaystyle\int \dfrac{dy}{dx}\,dx$, then use the point to find the constant $c$.",
    r"$y = 2x^2 - 3x + c$" + "\n" + r"Substitute $(1, 2)$: $2 = 2 - 3 + c \Rightarrow c = 3$" + "\n" + r"$y = 2x^2 - 3x + 3$, so at $x = 2$: $8 - 6 + 3$",
    r"The curve is $y = 2x^2 - 3x + 3$, and $y = 5$ when $x = 2$", "5", curve.subs(x, 2))

# ---------------------------------------------------------------- CHEMISTRY: STOICHIOMETRY
K, ST = "chemistry", "Stoichiometry"
RAM_NOTE = r"Relative atomic masses: H = 1, C = 12, N = 14, O = 16, Na = 23, Mg = 24, Al = 27, S = 32, Cl = 35.5, Ca = 40, Zn = 65."
AVOG = 6.02e23
MV = 24.0

Mr = 2 * 1 + 32 + 4 * 16
n = 49.0 / Mr
add(K, ST, "Mole concept", 1,
    r"Calculate the number of moles in $49\ \text{g}$ of sulphuric acid, $\text{H}_2\text{SO}_4$. (H = 1, S = 32, O = 16)",
    r"Mass $= 49\ \text{g}$" + "\n" + r"Formula: $\text{H}_2\text{SO}_4$" + "\n" + r"Find: amount in $\text{mol}$",
    r"$\text{Moles} = \dfrac{\text{mass}}{\text{molar mass}}$, where the molar mass is the relative formula mass in g/mol.",
    r"$M_r = 2(1) + 32 + 4(16) = 98$" + "\n" + r"$n = \dfrac{49}{98}$",
    fill(r"$n = <<n>>\ \text{mol}$", n=num(n)), fill(r"<<n>>\ \text{mol}", n=num(n)), n, "mol")

Mr = 40 + 12 + 3 * 16
mass = 0.25 * Mr
add(K, ST, "Mole concept", 1,
    r"What is the mass of $0.25$ mol of calcium carbonate, $\text{CaCO}_3$? (Ca = 40, C = 12, O = 16)",
    r"Amount $= 0.25\ \text{mol}$" + "\n" + r"Formula: $\text{CaCO}_3$" + "\n" + r"Find: mass in $\text{g}$",
    r"$\text{Mass} = \text{moles} \times \text{molar mass}$",
    fill(r"$M_r = 40 + 12 + 3(16) = <<Mr>>$" + "\n" + r"$m = 0.25 \times <<Mr>>$", Mr=Mr),
    fill(r"$m = <<m>>\ \text{g}$", m=num(mass)), fill(r"<<m>>\ \text{g}", m=num(mass)), mass, "g")

Mr = 2 * 1 + 16
n = 3.6 / Mr
N = n * AVOG
add(K, ST, "Mole concept", 2,
    r"How many molecules are there in $3.6\ \text{g}$ of water? (H = 1, O = 16; Avogadro constant $= 6.02 \times 10^{23}\ \text{mol}^{-1}$)",
    r"Mass of $\text{H}_2\text{O} = 3.6\ \text{g}$" + "\n" + r"$L = 6.02 \times 10^{23}\ \text{mol}^{-1}$" + "\n" + r"Find: number of molecules",
    r"Moles $= \dfrac{m}{M_r}$, then number of particles $= n \times L$",
    fill(r"$M_r = 2(1) + 16 = <<Mr>>$" + "\n" + r"$n = \dfrac{3.6}{<<Mr>>} = <<n>>\ \text{mol}$" + "\n" + r"$N = <<n>> \times 6.02 \times 10^{23}$", Mr=Mr, n=num(n)),
    fill(r"$N = <<N>>$ molecules", N=sci(N, 3)), sci(N, 3) + r"\ \text{molecules}", N, "molecules")

Mr = 2 * 27 + 3 * (32 + 4 * 16)
add(K, ST, "Mole concept", 2,
    r"Calculate the relative formula mass of aluminium sulphate, $\text{Al}_2(\text{SO}_4)_3$. (Al = 27, S = 32, O = 16)",
    r"Formula: $\text{Al}_2(\text{SO}_4)_3$" + "\n" + r"The bracket multiplier $3$ applies to everything inside it" + "\n" + r"Find: $M_r$ (no units, relative mass)",
    r"$M_r$ = sum of (number of atoms $\times$ relative atomic mass) for every atom in the formula.",
    r"$2(\text{Al}) = 2 \times 27 = 54$" + "\n" + r"$3(\text{SO}_4) = 3 \times (32 + 4 \times 16) = 3 \times 96 = 288$" + "\n" + r"$54 + 288$",
    fill(r"$M_r = <<m>>$", m=Mr), fill(r"<<m>>", m=Mr), Mr, "")

Mr = 40 + 12 + 48
n = 20.0 / Mr
mass = n * (12 + 32)
add(K, ST, "Reacting masses", 2,
    r"Calcium carbonate decomposes on heating: $\text{CaCO}_3 \rightarrow \text{CaO} + \text{CO}_2$. Calculate the mass of carbon dioxide produced from $20.0\ \text{g}$ of calcium carbonate. (Ca = 40, C = 12, O = 16)",
    r"Mass of $\text{CaCO}_3 = 20.0\ \text{g}$" + "\n" + r"Equation ratio $\text{CaCO}_3 : \text{CO}_2 = 1 : 1$" + "\n" + r"Find: mass of $\text{CO}_2$ in $\text{g}$",
    r"Moles of reactant $\rightarrow$ mole ratio from the equation $\rightarrow$ moles of product $\rightarrow$ mass $= n \times M_r$",
    fill(r"$M_r(\text{CaCO}_3) = 100$, so $n = \dfrac{20.0}{100} = <<n>>\ \text{mol}$" + "\n" + r"Ratio $1:1$, so $n(\text{CO}_2) = <<n>>\ \text{mol}$" + "\n" + r"$M_r(\text{CO}_2) = 44$, mass $= <<n>> \times 44$", n=num(n)),
    fill(r"$m = <<m>>\ \text{g}$", m=num(mass)), fill(r"<<m>>\ \text{g}", m=num(mass)), mass, "g")

nMg = 6.0 / 24
mass = nMg * 40
add(K, ST, "Reacting masses", 2,
    r"Magnesium burns in oxygen: $2\text{Mg} + \text{O}_2 \rightarrow 2\text{MgO}$. What mass of magnesium oxide forms when $6.0\ \text{g}$ of magnesium burns completely? (Mg = 24, O = 16)",
    r"Mass of $\text{Mg} = 6.0\ \text{g}$" + "\n" + r"Equation ratio $\text{Mg} : \text{MgO} = 2 : 2 = 1 : 1$" + "\n" + r"Find: mass of $\text{MgO}$ in $\text{g}$",
    r"Moles of reactant $\rightarrow$ mole ratio from the equation $\rightarrow$ moles of product $\rightarrow$ mass $= n \times M_r$",
    fill(r"$n(\text{Mg}) = \dfrac{6.0}{24} = <<n>>\ \text{mol}$" + "\n" + r"Ratio $1:1$, so $n(\text{MgO}) = <<n>>\ \text{mol}$" + "\n" + r"$M_r(\text{MgO}) = 24 + 16 = 40$, mass $= <<n>> \times 40$", n=num(nMg)),
    fill(r"$m = <<m>>\ \text{g}$", m=num(mass)), fill(r"<<m>>\ \text{g}", m=num(mass)), mass, "g")

theo = 10.0 / 100 * 56
actual = 3.8
pct = actual / theo * 100
add(K, ST, "Reacting masses", 3,
    r"$10.0\ \text{g}$ of calcium carbonate was heated strongly: $\text{CaCO}_3 \rightarrow \text{CaO} + \text{CO}_2$. Only $3.8\ \text{g}$ of calcium oxide was collected. Calculate the percentage yield. (Ca = 40, C = 12, O = 16)",
    r"Mass of $\text{CaCO}_3 = 10.0\ \text{g}$" + "\n" + r"Actual yield of $\text{CaO} = 3.8\ \text{g}$" + "\n" + r"Ratio $\text{CaCO}_3 : \text{CaO} = 1 : 1$" + "\n" + r"Find: percentage yield",
    r"$\text{Percentage yield} = \dfrac{\text{actual yield}}{\text{theoretical yield}} \times 100$",
    fill(r"$n(\text{CaCO}_3) = \dfrac{10.0}{100} = 0.100\ \text{mol} \Rightarrow n(\text{CaO}) = 0.100\ \text{mol}$" + "\n" + r"Theoretical mass $= 0.100 \times 56 = <<t>>\ \text{g}$" + "\n" + r"$\text{yield} = \dfrac{3.8}{<<t>>} \times 100$", t=num(theo)),
    fill(r"Percentage yield $= <<p>>\%$", p=num(pct, 3)), fill(r"<<p>>\%", p=num(pct, 3)), pct, "%")

nZn = 6.5 / 65
V = nZn * MV
add(K, ST, "Gas volumes", 2,
    r"Zinc reacts with dilute hydrochloric acid: $\text{Zn} + 2\text{HCl} \rightarrow \text{ZnCl}_2 + \text{H}_2$. What volume of hydrogen, measured at room temperature and pressure, is produced from $6.5\ \text{g}$ of zinc? (Zn = 65; molar gas volume at r.t.p. $= 24\ \text{dm}^3$)",
    r"Mass of $\text{Zn} = 6.5\ \text{g}$" + "\n" + r"Ratio $\text{Zn} : \text{H}_2 = 1 : 1$" + "\n" + r"Molar gas volume $= 24\ \text{dm}^3/\text{mol}$ at r.t.p." + "\n" + r"Find: $V(\text{H}_2)$ in $\text{dm}^3$",
    r"Moles of reactant $\rightarrow$ mole ratio $\rightarrow$ moles of gas, then $V = n \times 24\ \text{dm}^3$",
    fill(r"$n(\text{Zn}) = \dfrac{6.5}{65} = <<n>>\ \text{mol} \Rightarrow n(\text{H}_2) = <<n>>\ \text{mol}$" + "\n" + r"$V = <<n>> \times 24$", n=num(nZn)),
    fill(r"$V = <<v>>\ \text{dm}^3$", v=num(V)), fill(r"<<v>>\ \text{dm}^3", v=num(V)), V, "dm³")

nC = 5.0 / 100
V = nC * MV
add(K, ST, "Gas volumes", 2,
    r"Excess dilute hydrochloric acid is added to $5.0\ \text{g}$ of calcium carbonate: $\text{CaCO}_3 + 2\text{HCl} \rightarrow \text{CaCl}_2 + \text{H}_2\text{O} + \text{CO}_2$. Calculate the volume of carbon dioxide at r.t.p. (Ca = 40, C = 12, O = 16; molar gas volume $= 24\ \text{dm}^3$)",
    r"Mass of $\text{CaCO}_3 = 5.0\ \text{g}$" + "\n" + r"Ratio $\text{CaCO}_3 : \text{CO}_2 = 1 : 1$" + "\n" + r"Molar gas volume $= 24\ \text{dm}^3/\text{mol}$" + "\n" + r"Find: $V(\text{CO}_2)$ in $\text{dm}^3$",
    r"Moles $= \dfrac{m}{M_r}$, mole ratio from the equation, then $V = n \times 24\ \text{dm}^3$",
    fill(r"$n(\text{CaCO}_3) = \dfrac{5.0}{100} = <<n>>\ \text{mol} \Rightarrow n(\text{CO}_2) = <<n>>\ \text{mol}$" + "\n" + r"$V = <<n>> \times 24$", n=num(nC)),
    fill(r"$V = <<v>>\ \text{dm}^3$", v=num(V)), fill(r"<<v>>\ \text{dm}^3", v=num(V)), V, "dm³")

Vch4 = 2.4
Vo2 = 2 * Vch4
add(K, ST, "Gas volumes", 3,
    r"Methane burns completely: $\text{CH}_4 + 2\text{O}_2 \rightarrow \text{CO}_2 + 2\text{H}_2\text{O}$. What volume of oxygen is needed to burn $2.4\ \text{dm}^3$ of methane? (All gas volumes measured at the same temperature and pressure.)",
    r"$V(\text{CH}_4) = 2.4\ \text{dm}^3$" + "\n" + r"Equation ratio $\text{CH}_4 : \text{O}_2 = 1 : 2$" + "\n" + r"Same conditions throughout" + "\n" + r"Find: $V(\text{O}_2)$ in $\text{dm}^3$",
    r"Gay-Lussac / Avogadro: at the same temperature and pressure, gas volumes are in the same ratio as the moles in the equation.",
    fill(r"$\dfrac{V(\text{O}_2)}{V(\text{CH}_4)} = \dfrac{2}{1}$" + "\n" + r"$V(\text{O}_2) = 2 \times <<v>>$", v=num(Vch4)),
    fill(r"$V(\text{O}_2) = <<v>>\ \text{dm}^3$", v=num(Vo2)), fill(r"<<v>>\ \text{dm}^3", v=num(Vo2)), Vo2, "dm³")

n = 4.0 / 40
Cm = n / 0.5
add(K, ST, "Solutions & titration", 2,
    r"$4.0\ \text{g}$ of sodium hydroxide is dissolved in water to make $500\ \text{cm}^3$ of solution. Calculate the molarity of the solution. (Na = 23, O = 16, H = 1)",
    r"Mass of $\text{NaOH} = 4.0\ \text{g}$" + "\n" + r"Volume $= 500\ \text{cm}^3 = 0.500\ \text{dm}^3$ (convert $\div 1000$)" + "\n" + r"Find: concentration in $\text{mol/dm}^3$",
    r"$\text{Molarity} = \dfrac{\text{moles of solute}}{\text{volume in dm}^3}$",
    fill(r"$M_r(\text{NaOH}) = 40$, so $n = \dfrac{4.0}{40} = <<n>>\ \text{mol}$" + "\n" + r"$C = \dfrac{<<n>>}{0.500}$", n=num(n)),
    fill(r"$C = <<c>>\ \text{mol/dm}^3$", c=num(Cm)), fill(r"<<c>>\ \text{mol/dm}^3", c=num(Cm)), Cm, "mol/dm³")

nNaOH = 0.10 * 25.0 / 1000
nAcid = nNaOH / 2
Ca = nAcid / (20.0 / 1000)
add(K, ST, "Solutions & titration", 3,
    r"$25.0\ \text{cm}^3$ of $0.10\ \text{M}$ sodium hydroxide was neutralised by $20.0\ \text{cm}^3$ of sulphuric acid: $2\text{NaOH} + \text{H}_2\text{SO}_4 \rightarrow \text{Na}_2\text{SO}_4 + 2\text{H}_2\text{O}$. Find the molarity of the acid.",
    r"$V(\text{NaOH}) = 25.0\ \text{cm}^3$, $C = 0.10\ \text{mol/dm}^3$" + "\n" + r"$V(\text{acid}) = 20.0\ \text{cm}^3$" + "\n" + r"Ratio $\text{NaOH} : \text{H}_2\text{SO}_4 = 2 : 1$" + "\n" + r"Find: $C(\text{H}_2\text{SO}_4)$ in $\text{mol/dm}^3$",
    r"Moles $= C \times \dfrac{V}{1000}$; use the mole ratio; then $C = \dfrac{n}{V/1000}$",
    fill(r"$n(\text{NaOH}) = 0.10 \times \dfrac{25.0}{1000} = <<a>>\ \text{mol}$" + "\n" + r"$n(\text{H}_2\text{SO}_4) = \dfrac{<<a>>}{2} = <<b>>\ \text{mol}$" + "\n" + r"$C = \dfrac{<<b>>}{0.0200}$", a=num(nNaOH), b=num(nAcid)),
    fill(r"$C = <<c>>\ \text{mol/dm}^3$", c=num(Ca)), fill(r"<<c>>\ \text{mol/dm}^3", c=num(Ca)), Ca, "mol/dm³")

V2 = 250.0
V1 = 0.50 * V2 / 2.0
add(K, ST, "Solutions & titration", 2,
    r"What volume of $2.0\ \text{M}$ hydrochloric acid is needed to prepare $250\ \text{cm}^3$ of $0.50\ \text{M}$ acid by dilution?",
    r"$C_1 = 2.0\ \text{mol/dm}^3$ (stock), $V_1 = ?$" + "\n" + r"$C_2 = 0.50\ \text{mol/dm}^3$, $V_2 = 250\ \text{cm}^3$" + "\n" + r"Find: $V_1$ in $\text{cm}^3$",
    r"Moles of solute stay the same on dilution: $C_1V_1 = C_2V_2$",
    fill(r"$V_1 = \dfrac{C_2V_2}{C_1} = \dfrac{0.50 \times 250}{2.0} = \dfrac{<<a>>}{2.0}$", a=num(0.5 * V2)),
    fill(r"$V_1 = <<v>>\ \text{cm}^3$", v=num(V1)), fill(r"<<v>>\ \text{cm}^3", v=num(V1)), V1, "cm³")

n = 0.20 * 250.0 / 1000
mass = n * 58.5
add(K, ST, "Solutions & titration", 3,
    r"Calculate the mass of sodium chloride in $250\ \text{cm}^3$ of a $0.20\ \text{M}$ solution. (Na = 23, Cl = 35.5)",
    r"$C = 0.20\ \text{mol/dm}^3$" + "\n" + r"$V = 250\ \text{cm}^3 = 0.250\ \text{dm}^3$" + "\n" + r"$M_r(\text{NaCl}) = 23 + 35.5 = 58.5$" + "\n" + r"Find: mass in $\text{g}$",
    r"Moles $= C \times V(\text{dm}^3)$, then mass $= n \times M_r$",
    fill(r"$n = 0.20 \times 0.250 = <<n>>\ \text{mol}$" + "\n" + r"$m = <<n>> \times 58.5$", n=num(n)),
    fill(r"$m = <<m>>\ \text{g}$", m=num(mass, 3)), fill(r"<<m>>\ \text{g}", m=num(mass, 3)), mass, "g")

# ---------------------------------------------------------------- write
total = 0
for subject, items in banks.items():
    with open(os.path.join(OUT, f"{subject}.json"), "w") as fh:
        json.dump(items, fh, indent=1, ensure_ascii=False)
    total += len(items)
    print(f"{subject}: {len(items)} questions")
print("total", total)
