// Everything a sandbox needs from the network. Pinned, loaded only inside the sandboxed iframe, never bundled.

/** Babel 7 (Babel 8 renamed the TypeScript preset options this runtime uses). ~3 MB, cached by the browser. */
export const BABEL_URL = "https://cdn.jsdelivr.net/npm/@babel/standalone@7.29.18/babel.min.js";
/** Pyodide (CPython 3.12 on WebAssembly). The full distribution also serves numpy, matplotlib, pandas and friends. */
export const PYODIDE_VERSION = "0.27.7";
export const PYODIDE_INDEX = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
/** npm packages imported by web projects ("import confetti from 'canvas-confetti'") come from esm.sh as ES modules. */
export const ESM_CDN = "https://esm.sh/";
/** React is pinned so every package shares one copy. Users can still import "react@18" explicitly. */
export const PINS: Record<string, string> = { react: "19.2.0", "react-dom": "19.2.0" };
