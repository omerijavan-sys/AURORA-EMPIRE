import type { Template } from "./types.ts";

export const pythonLab: Template = {
  id: "python-lab",
  name: "Python Data & Math Lab",
  blurb: "Real CPython in your browser (Pyodide): numpy stats, primes and a matplotlib chart.",
  runtime: "python",
  accent: "from-gold to-amber-200",
  open: "main.py",
  files: [
    {
      path: "main.py",
      content: `"""Python Data & Math Lab: runs 100% in your browser with Pyodide (CPython on WebAssembly)."""
import math
import numpy as np
import matplotlib.pyplot as plt

from mathlab import primes_up_to, describe

print("Hello from Python", ".".join(map(str, __import__("sys").version_info[:3])), "in your browser!")

# 1. Number theory
primes = primes_up_to(100)
print(f"\\n{len(primes)} primes below 100:", primes)
print("Golden ratio:", (1 + math.sqrt(5)) / 2)

# 2. Statistics with numpy
rng = np.random.default_rng(seed=7)
scores = rng.normal(loc=68, scale=12, size=200).clip(0, 100)
print("\\nExam scores:", describe(scores))

# 3. A chart: shown in the preview when plt.show() runs
x = np.linspace(0, 4 * np.pi, 400)
fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(9, 3.4))
ax1.plot(x, np.sin(x), color="#ef4444", label="sin x")
ax1.plot(x, np.cos(x) * np.exp(-x / 8), color="#f59e0b", label="damped cos x")
ax1.set_title("Waves")
ax1.legend()
ax2.hist(scores, bins=20, color="#f59e0b", edgecolor="#7c2d12")
ax2.set_title("Score distribution")
fig.tight_layout()
plt.show()

# Try the console below: type  describe(scores)  or  primes_up_to(30)
`,
    },
    {
      path: "mathlab.py",
      content: `"""Helpers imported by main.py: local modules work like on your laptop."""
import numpy as np


def primes_up_to(n: int) -> list[int]:
    """Sieve of Eratosthenes."""
    sieve = np.ones(n + 1, dtype=bool)
    sieve[:2] = False
    for i in range(2, int(n ** 0.5) + 1):
        if sieve[i]:
            sieve[i * i :: i] = False
    return [int(i) for i in np.flatnonzero(sieve)]


def describe(values) -> dict:
    v = np.asarray(values, dtype=float)
    return {
        "n": int(v.size),
        "mean": round(float(v.mean()), 2),
        "median": round(float(np.median(v)), 2),
        "std": round(float(v.std(ddof=1)), 2),
        "min": round(float(v.min()), 2),
        "max": round(float(v.max()), 2),
    }
`,
    },
  ],
};
