// The project model shared by the editor, the sandbox runtimes, the local library, exports and the publish API.

export type Runtime = "web" | "python";

export interface ProjectFile {
  /** Relative POSIX path, e.g. "src/App.jsx". Never starts with "/" and never contains "..". */
  path: string;
  content: string;
}

export interface Project {
  id: string;
  title: string;
  runtime: Runtime;
  /** Template the project started from (informational). */
  template: string;
  files: ProjectFile[];
  createdAt: number;
  updatedAt: number;
  /** Set when the project was remixed from a published app. */
  remixOf?: string;
}

export const RUNTIME_LABEL: Record<Runtime, string> = { web: "Web · React/HTML", python: "Python · Pyodide" };
