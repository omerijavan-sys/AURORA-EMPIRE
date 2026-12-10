import type { Template } from "../templates/types.ts";
import { newProjectId } from "./library.ts";
import type { Snapshot } from "./snapshot.ts";
import type { Project } from "./types.ts";

export function projectFromTemplate(t: Template): Project {
  const now = Date.now();
  return { id: newProjectId(), title: t.name, runtime: t.runtime, template: t.id, files: t.files.map((f) => ({ ...f })), createdAt: now, updatedAt: now };
}

export function projectFromSnapshot(s: Snapshot, remixOf?: string): Project {
  const now = Date.now();
  return {
    id: newProjectId(),
    title: s.title.startsWith("Remix of ") ? s.title : `Remix of ${s.title}`.slice(0, 80),
    runtime: s.runtime,
    template: "remix",
    files: s.files.map((f) => ({ ...f })),
    createdAt: now,
    updatedAt: now,
    ...(remixOf ? { remixOf } : {}),
  };
}
