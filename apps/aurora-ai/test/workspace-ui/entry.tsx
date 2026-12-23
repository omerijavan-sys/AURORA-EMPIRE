import { createRoot } from "react-dom/client";
import { act } from "react";
import Workspace from "@/workspace/Workspace";
import { answers, sent } from "./stubs/chatApi";
export { answers, sent };
export function mount(el: HTMLElement) {
  const root = createRoot(el);
  act(() => { root.render(<Workspace onClose={() => {}} onOpenConnectors={() => {}} onOpenAuraCode={() => {}} />); });
  return root;
}
