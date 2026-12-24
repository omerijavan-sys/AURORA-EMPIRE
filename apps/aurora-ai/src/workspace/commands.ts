/**
 * Aurora Workspace 3.8: slash commands in the chat box, like Claude Code's. Built-in ones act on the Workspace (/plan,
 * /clear, /compact, /undo, /mode) or send Aurora a ready-made request (/init, /review, /test, /explain). A project adds its
 * own by saving a Markdown file in .aurora/commands/ (for example .aurora/commands/deploy-notes.md is /deploy-notes): the
 * file's text is sent to Aurora, with $ARGUMENTS replaced by what was typed after the command.
 */

export type Builtin = "help" | "plan" | "build" | "clear" | "compact" | "undo" | "mode" | "init" | "review" | "test" | "explain";
export type Command = { name: string; about: string; args?: string; custom?: boolean };

export const BUILTINS: (Command & { name: Builtin })[] = [
  { name: "plan", about: "Plan mode on or off: Aurora reads and plans, nothing changes until you tap Build it", args: "[task]" },
  { name: "build", about: "Leave Plan mode and carry out Aurora's plan" },
  { name: "review", about: "Aurora reviews the code for bugs, security and quality (changes nothing)", args: "[file or focus]" },
  { name: "test", about: "Run the project's install, build and tests, and fix what fails" },
  { name: "init", about: "Aurora reads the project and writes AURORA.md, its memory" },
  { name: "explain", about: "Aurora explains how the project (or a file) works", args: "[file]" },
  { name: "compact", about: "Summarise the chat to free up context" },
  { name: "clear", about: "Clear the context and start fresh (files stay)" },
  { name: "undo", about: "Undo Aurora's last change to a file" },
  { name: "mode", about: "Permission mode: ask, safe or auto", args: "ask|safe|auto" },
  { name: "help", about: "List the commands, your own ones too" },
];

export const COMMANDS_DIR = ".aurora/commands/";
/** The project's own commands: each Markdown file in .aurora/commands/ (lowercase letters, digits, - and _). */
export function customCommands(files: ReadonlyMap<string, string>): (Command & { prompt: string })[] {
  const out: (Command & { prompt: string })[] = [];
  for (const [path, text] of files) {
    if (!path.startsWith(COMMANDS_DIR)) continue;
    const m = /^([a-z0-9][a-z0-9_-]{0,39})\.md$/i.exec(path.slice(COMMANDS_DIR.length));
    if (!m || BUILTINS.some((b) => b.name === m[1].toLowerCase())) continue;
    const first = text.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "").trim() ?? "";
    out.push({ name: m[1].toLowerCase(), about: first.slice(0, 80) || `From ${path}`, custom: true, prompt: text });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The commands whose name starts with what's typed after "/" (shown while typing the command's name). */
export function suggest(text: string, all: Command[]): Command[] {
  const m = /^\/([\w-]*)$/.exec(text);
  if (!m) return [];
  const q = m[1].toLowerCase();
  return all.filter((c) => c.name.startsWith(q)).slice(0, 12);
}

export type Parsed =
  | { kind: "builtin"; name: Builtin; args: string }
  | { kind: "custom"; name: string; prompt: string }
  | { kind: "unknown"; name: string }
  | null;
/** What a message starting with "/" asks for (null when it isn't a command: a path like /src/app.ts is sent as it is). */
export function parse(text: string, files: ReadonlyMap<string, string>): Parsed {
  const m = /^\/([a-z0-9][\w-]*)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!m) return null;
  const name = m[1].toLowerCase(), args = (m[2] ?? "").trim();
  const b = BUILTINS.find((x) => x.name === name);
  if (b) return { kind: "builtin", name: b.name, args };
  const c = customCommands(files).find((x) => x.name === name);
  if (c) return { kind: "custom", name, prompt: fill(c.prompt, args) };
  return { kind: "unknown", name };
}
/** A custom command's text with $ARGUMENTS filled in (or what was typed added at the end when the file has no $ARGUMENTS). */
export function fill(prompt: string, args: string): string {
  if (prompt.includes("$ARGUMENTS")) return prompt.split("$ARGUMENTS").join(args);
  return args ? `${prompt.trim()}\n\n${args}` : prompt.trim();
}

/** The requests the built-in commands send to Aurora. */
export const PROMPTS = {
  init: "Read through this project (list the files and read the important ones) and write AURORA.md, the project's memory: what it is, the stack and how to run, build and test it, the folder layout, the conventions and rules to keep, where secrets are kept (names only, never values), and how it's deployed. Keep it short and accurate; say what you couldn't tell.",
  review: (focus: string) => `Review ${focus ? focus : "this project's code"} like a careful senior engineer. Look for bugs, crashes, security problems (secrets in code, unsafe input, XSS, injection), broken links between files, accessibility problems and anything that would confuse a user. Read the files you need. Don't change any files. Reply with the findings, most serious first, each with the file and line, why it matters and the fix you suggest. Say plainly if you found nothing serious.`,
  test: "Run test_program with step \"all\" to install, build, test and start the program. If anything fails, find the cause, fix it and run it again until everything passes. Then tell me what passed.",
  explain: (file: string) => `Explain ${file ? file : "how this project is organised and how it works"} in plain words: what each part does and how they fit together. Read the files you need, change nothing, and keep it short.`,
  build: "Go ahead and carry out the plan above, step by step. Check your work when you're done.",
};

/** /help's answer: the built-in commands and the project's own. */
export function helpText(custom: Command[]): string {
  const line = (c: Command) => `/${c.name}${c.args ? ` ${c.args}` : ""}: ${c.about}`;
  return [
    "Commands (type / to see them as you type):",
    ...BUILTINS.map(line),
    custom.length ? `\nThis project's own commands:\n${custom.map(line).join("\n")}` : `\nAdd your own: save a Markdown file in ${COMMANDS_DIR} (like ${COMMANDS_DIR}release-notes.md for /release-notes). Its text is sent to Aurora, with $ARGUMENTS replaced by what you type after the command.`,
  ].join("\n");
}
