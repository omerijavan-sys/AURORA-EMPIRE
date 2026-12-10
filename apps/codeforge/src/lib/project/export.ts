// Exports: a ready-to-run .zip of the project, and a single standalone .html that runs anywhere (double-click it).

import JSZip from "jszip";
import { buildDocument, pickPythonEntry } from "../runtime/document.ts";
import { comparePaths } from "./paths.ts";
import type { Project } from "./types.ts";

export function slug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "codeforge-project";
}

export function standaloneHtml(p: Pick<Project, "title" | "runtime" | "files">): string {
  return buildDocument(p.runtime, p.files, { bridge: false, overlay: true, title: p.title });
}

export function readme(p: Pick<Project, "title" | "runtime" | "files">): string {
  const files = [...p.files].sort((a, b) => comparePaths(a.path, b.path)).map((f) => `- \`${f.path}\``);
  const run =
    p.runtime === "python"
      ? [
          "## Run it",
          "",
          `- In a browser: open \`standalone.html\` (Pyodide loads from a CDN the first time).`,
          `- On your computer: \`python ${pickPythonEntry(p.files) ?? "main.py"}\` (install numpy/matplotlib if the code uses them).`,
        ]
      : [
          "## Run it",
          "",
          "- Double-click `standalone.html`: it bundles every file and loads Babel and npm packages from CDNs as needed.",
          "- Or serve this folder (`npx serve .`) and open `index.html`. Plain HTML/CSS/JS projects run as-is; projects with",
          "  JSX/TypeScript or npm imports need the standalone file or a bundler such as Vite.",
        ];
  return [`# ${p.title}`, "", "Made with CodeForge Live.", "", "## Files", "", ...files, "", ...run, ""].join("\n");
}

export async function zipProject(p: Pick<Project, "title" | "runtime" | "files">): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder(slug(p.title))!;
  for (const f of p.files) root.file(f.path, f.content);
  root.file("standalone.html", standaloneHtml(p));
  if (!p.files.some((f) => f.path.toLowerCase() === "readme.md")) root.file("README.md", readme(p));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export function download(name: string, data: Blob | string, type = "text/html") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
