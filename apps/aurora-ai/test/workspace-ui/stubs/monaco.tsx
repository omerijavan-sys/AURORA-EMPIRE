// Monaco can't run in jsdom: the editor is a textarea here, the diff a pre
export const loader = { config() {}, init: () => Promise.reject(new Error("no monaco in tests")) };
export default function Editor() { return null; }
export function DiffEditor() { return null; }
