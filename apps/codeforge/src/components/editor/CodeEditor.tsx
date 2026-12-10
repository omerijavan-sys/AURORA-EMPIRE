"use client";

import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, foldGutter, indentOnInput, indentUnit } from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import { useEffect, useRef } from "react";
import { languageFor } from "./languages";
import { obsidianHighlight, obsidianTheme } from "./theme";

interface Props {
  path: string;
  value: string;
  onChange: (path: string, value: string) => void;
  onRun?: () => void;
  onSave?: () => void;
  wrap?: boolean;
}

/**
 * CodeMirror 6 with one EditorState per file, so each tab keeps its own undo history, selection and scroll.
 * States are reused while the component lives; an outside change (template, remix) replaces the document.
 */
export function CodeEditor({ path, value, onChange, onRun, onSave, wrap = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const states = useRef(new Map<string, EditorState>());
  const scroll = useRef(new Map<string, number>());
  const current = useRef(path);
  const handlers = useRef({ onChange, onRun, onSave });
  handlers.current = { onChange, onRun, onSave };

  const makeState = (p: string, doc: string): EditorState => {
    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLineGutter(),
      foldGutter(),
      history(),
      drawSelection(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      indentUnit.of(p.endsWith(".py") ? "    " : "  "),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      keymap.of([
        { key: "Mod-Enter", run: () => (handlers.current.onRun?.(), true), preventDefault: true },
        { key: "Mod-s", run: () => (handlers.current.onSave?.(), true), preventDefault: true },
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      languageFor(p),
      obsidianTheme,
      obsidianHighlight,
      wrap ? EditorView.lineWrapping : [],
      EditorView.updateListener.of((u) => {
        if (u.docChanged) handlers.current.onChange(p, u.state.doc.toString());
      }),
      EditorView.contentAttributes.of({ "aria-label": `Code editor: ${p}`, spellcheck: "false", autocapitalize: "off", autocorrect: "off" }),
    ];
    return EditorState.create({ doc, extensions });
  };

  // Mount once.
  useEffect(() => {
    if (!host.current) return;
    const state = makeState(path, value);
    states.current.set(path, state);
    view.current = new EditorView({ state, parent: host.current });
    return () => {
      view.current?.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch files, or take an outside change to the current one.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    if (current.current !== path) {
      states.current.set(current.current, v.state);
      scroll.current.set(current.current, v.scrollDOM.scrollTop);
      let next = states.current.get(path);
      if (!next || next.doc.toString() !== value) next = makeState(path, value);
      v.setState(next);
      current.current = path;
      requestAnimationFrame(() => {
        v.scrollDOM.scrollTop = scroll.current.get(path) ?? 0;
        v.focus();
      });
    } else if (v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, value]);

  // Drop cached states for files that no longer exist is handled by the parent remounting on project change.
  return <div ref={host} className="h-full min-h-0 overflow-hidden" />;
}
