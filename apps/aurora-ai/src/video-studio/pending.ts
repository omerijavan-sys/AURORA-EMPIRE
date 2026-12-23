/** Files picked on the Video Studio home (Upload Video) waiting for their new project to open. */
const pending = new Map<string, File[]>();
export const setPending = (project: string, files: File[]) => pending.set(project, files);
export const takePending = (project: string) => { const f = pending.get(project) ?? []; pending.delete(project); return f; };
