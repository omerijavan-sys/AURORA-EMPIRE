// Path rules for project files. The same rules guard the editor, the importer and the publish API.

export const MAX_FILES = 40;
export const MAX_PATH = 96;
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.\- ]{0,63}$/;

/** Turns user input like "./src//App.jsx" into "src/App.jsx", or returns null when the path isn't allowed. */
export function cleanPath(input: string): string | null {
  const parts = input.trim().replace(/\\/g, "/").split("/").filter((p) => p && p !== ".");
  if (!parts.length || parts.length > 5) return null;
  if (parts.some((p) => p === ".." || !SEGMENT.test(p) || p.endsWith(" "))) return null;
  const path = parts.join("/");
  return path.length <= MAX_PATH ? path : null;
}

export function extname(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1);
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

export function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function dirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

export type Lang = "html" | "css" | "javascript" | "jsx" | "typescript" | "tsx" | "python" | "json" | "markdown" | "text";

export function langOf(path: string): Lang {
  switch (extname(path)) {
    case "html":
    case "htm":
      return "html";
    case "css":
      return "css";
    case "js":
    case "mjs":
    case "cjs":
      return "javascript";
    case "jsx":
      return "jsx";
    case "ts":
      return "typescript";
    case "tsx":
      return "tsx";
    case "py":
      return "python";
    case "json":
      return "json";
    case "md":
      return "markdown";
    default:
      return "text";
  }
}

/** Sort for the explorer and exports: folders first, then files, alphabetical. */
export function comparePaths(a: string, b: string): number {
  const pa = a.split("/");
  const pb = b.split("/");
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const lastA = i === pa.length - 1;
    const lastB = i === pb.length - 1;
    if (pa[i] !== pb[i]) {
      if (lastA !== lastB) return lastA ? 1 : -1;
      return pa[i].localeCompare(pb[i]);
    }
  }
  return pa.length - pb.length;
}
