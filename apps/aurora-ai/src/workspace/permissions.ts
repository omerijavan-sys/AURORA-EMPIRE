import { TOOLS, type ToolName } from "./tools";

/**
 * Permission modes, like Claude's:
 *   ask   Ask Always: every step asks first (reads through a popup, file changes through the diff review)
 *   safe  Auto Safe (default): reads, searches, plans and page reads run on their own; file changes wait for review
 *   auto  Full Auto: file changes apply at once too (and can be undone)
 * Whatever the mode, the steps in ALWAYS_ASK ask first, and "Always allow" can't cover them.
 */
export type Mode = "ask" | "safe" | "auto";
export const MODES: { id: Mode; name: string; about: string }[] = [
  { id: "ask", name: "Ask Always", about: "Aurora asks before every step, even reading a file. File changes wait for your review." },
  { id: "safe", name: "Auto Safe", about: "Reading, searching and planning run on their own. File changes wait for your review. Recommended." },
  { id: "auto", name: "Full Auto", about: "File changes apply at once (you can undo them). Deletes and other risky steps still ask." },
];

/**
 *   run     do it now
 *   ask     show the Allow / Deny / Always allow popup first
 *   review  stage the change as a diff for Accept / Reject
 *   apply   apply the change now (Full Auto, or Always allow for this kind of change)
 *   later   not set up yet: run nothing, tell Aurora
 */
export type Decision = "run" | "ask" | "review" | "apply" | "later";

export function decide(tool: ToolName, mode: Mode, rules: ReadonlySet<string>): Decision {
  const kind = TOOLS[tool].kind;
  if (kind === "later") return "later";
  if (kind === "always") return "ask";
  if (kind === "safe") return mode === "ask" && !rules.has(tool) ? "ask" : "run";
  if (kind === "exec") return mode === "auto" || rules.has(tool) ? "run" : "ask";
  // a file change
  if (mode === "auto" || rules.has(tool)) return "apply";
  return "review";
}

/** "Always allow for this project" is offered for these kinds of step only. */
export const canAlwaysAllow = (tool: ToolName) => TOOLS[tool].kind === "safe" || TOOLS[tool].kind === "write" || TOOLS[tool].kind === "exec";
