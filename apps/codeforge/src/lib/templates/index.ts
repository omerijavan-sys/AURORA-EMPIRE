import { apiTester } from "./api-tester.ts";
import { canvasGame } from "./canvas-game.ts";
import { pythonLab } from "./python-lab.ts";
import { reactGlass } from "./react-glass.ts";
import type { Template } from "./types.ts";

export type { Template } from "./types.ts";

const blankWeb: Template = {
  id: "blank-web",
  name: "Blank HTML/CSS/JS",
  blurb: "An empty page with a stylesheet and a script.",
  runtime: "web",
  accent: "from-zinc-400 to-zinc-200",
  open: "index.html",
  files: [
    { path: "index.html", content: '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <link rel="stylesheet" href="style.css" />\n  </head>\n  <body>\n    <h1>Hello, world</h1>\n    <script src="script.js"></script>\n  </body>\n</html>\n' },
    { path: "style.css", content: "body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #050505;\n  color: #fafafa;\n  font-family: system-ui, sans-serif;\n}\n" },
    { path: "script.js", content: 'console.log("Ready!");\n' },
  ],
};

const blankPython: Template = {
  id: "blank-python",
  name: "Blank Python",
  blurb: "One main.py, ready to run.",
  runtime: "python",
  accent: "from-zinc-400 to-zinc-200",
  open: "main.py",
  files: [{ path: "main.py", content: 'print("Hello from Python!")\n' }],
};

export const TEMPLATES: Template[] = [reactGlass, canvasGame, pythonLab, apiTester];
export const BLANKS: Template[] = [blankWeb, blankPython];
export const ALL_TEMPLATES = [...TEMPLATES, ...BLANKS];

export function templateById(id: string): Template | undefined {
  return ALL_TEMPLATES.find((t) => t.id === id);
}
