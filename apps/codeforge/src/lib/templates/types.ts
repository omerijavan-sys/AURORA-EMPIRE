import type { ProjectFile, Runtime } from "../project/types.ts";

export interface Template {
  id: string;
  name: string;
  blurb: string;
  runtime: Runtime;
  /** Tailwind gradient classes for the card. */
  accent: string;
  /** File opened first in the editor. */
  open: string;
  files: ProjectFile[];
}
